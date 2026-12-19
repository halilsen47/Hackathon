// Gönüllü paneli: onay durumu (§6.2), müsaitlik anahtarı ve gelen çağrı (§6.4).
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { offerApi, sessionsApi, volunteerApi } from "../../api/endpoints";
import { ApiError, errorMessage, parseUtc } from "../../api/http";
import type { IncomingOffer, PresenceStatus, VolunteerProfile } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Badge, Button, Card, PageHeader, Spinner } from "../../components/ui";
import { cx } from "../../lib/cx";
import { difficultyLabel, levelLabel, presenceLabel } from "../../lib/format";
import { useHubEvent } from "../../realtime/RealtimeContext";


export function VolunteerHome() {
  const { user, refresh } = useAuth();
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Onay durumu admin tarafında değişmiş olabilir: açılışta güncelle.
  useEffect(() => {
    void refresh();
    volunteerApi.me().then(setProfile).catch((e) => setError(errorMessage(e)));
  }, [refresh]);

  const status = profile?.approvalStatus ?? user?.volunteerStatus;

  if (error) return <Alert>{error}</Alert>;
  if (!profile) return <Spinner label="Yükleniyor" />;

  if (status !== "Approved") return <ApprovalNotice profile={profile} />;
  return <ApprovedPanel profile={profile} onProfile={setProfile} />;
}

function ApprovalNotice({ profile }: { profile: VolunteerProfile }) {
  const s = profile.approvalStatus;
  const content = {
    Pending: { tone: "amber" as const, title: "Başvurunuz inceleniyor", text: "Yönetici onayından sonra müsait olup öğrencilerden çağrı alabileceksiniz. Bu sırada profilinizi düzenleyebilirsiniz." },
    Rejected: { tone: "rose" as const, title: "Başvurunuz reddedildi", text: "Profilinizi güncelleyip yöneticiyle iletişime geçebilirsiniz." },
    Suspended: { tone: "rose" as const, title: "Hesabınız askıya alındı", text: "Bu süre içinde çağrı alamazsınız." },
    Approved: null,
  }[s];
  if (!content) return null;

  return (
    <div className="mx-auto max-w-xl">
      <Card className="text-center">
        <div className="mb-4 flex justify-center"><Badge tone={content.tone}>{content.title}</Badge></div>
        <h1 className="text-xl font-bold text-stone-900">Merhaba {profile.fullName.split(" ")[0]}</h1>
        <p className="mt-2 text-stone-600">{content.text}</p>
        {profile.reviewNote && (
          <blockquote className="mt-4 rounded-lg bg-stone-50 p-3 text-left text-sm text-stone-700">
            <span className="block text-xs font-semibold text-stone-500">Yönetici notu</span>
            {profile.reviewNote}
          </blockquote>
        )}
        <Link to="/volunteer/profile" className="mt-6 inline-block"><Button variant="secondary">Profilimi düzenle</Button></Link>
      </Card>
    </div>
  );
}

function ApprovedPanel({ profile, onProfile }: { profile: VolunteerProfile; onProfile: (p: VolunteerProfile) => void }) {
  const navigate = useNavigate();
  const [presence, setPresence] = useState<PresenceStatus>(profile.presence);
  const [offer, setOffer] = useState<IncomingOffer | null>(null);
  const [notice, setNotice] = useState<{ tone: "amber" | "rose" | "sky"; text: string } | null>(null);
  const [toggling, setToggling] = useState(false);
  const [activeQuestion, setActiveQuestion] = useState<string | null>(null);

  // Meşgulken canlı bir oturum varsa "Oturuma dön" (sayfa yenilendiyse odaya geri dönmek için).
  useEffect(() => {
    if (presence !== "Busy") { setActiveQuestion(null); return; }
    sessionsApi.active()
      .then((a) => setActiveQuestion(a?.questionId ?? null))
      .catch(() => setActiveQuestion(null));
  }, [presence]);

  const resync = useCallback(async () => {
    try {
      const [me, current] = await Promise.all([volunteerApi.me(), volunteerApi.currentOffer()]);
      onProfile(me);
      setPresence(me.presence);
      setOffer(current ?? null);
    } catch { /* bir sonraki olayda toparlanır */ }
  }, [onProfile]);

  useEffect(() => { volunteerApi.currentOffer().then((o) => setOffer(o ?? null)).catch(() => {}); }, []);

  useHubEvent("questionOffered", (o) => { setOffer(o); setNotice(null); });
  useHubEvent("offerWithdrawn", (e) => {
    setOffer((cur) => (cur?.offerId === e.offerId ? null : cur));
    setNotice(e.reason === "timeout"
      ? { tone: "amber", text: "Çağrıyı kaçırdınız. Tekrar çağrı almak için müsaitlik anahtarını açın." }
      : { tone: "sky", text: "Öğrenci soruyu iptal etti." });
  });
  useHubEvent("presenceChanged", (e) => setPresence(e.presence));
  useHubEvent("reconnected", () => void resync());

  async function toggle() {
    const next = presence === "Available" ? "Offline" : "Available";
    setToggling(true);
    setNotice(null);
    try {
      const res = await volunteerApi.setPresence(next);
      setPresence(res.presence);
    } catch (err) {
      setNotice({ tone: "rose", text: errorMessage(err) });
    } finally {
      setToggling(false);
    }
  }

  return (
    <div>
      <PageHeader title={`Merhaba ${profile.fullName.split(" ")[0]}`} subtitle="Müsait olduğunuzda size uygun sorular anında buraya düşer." />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-stone-500">Durumunuz</p>
              <p className="mt-1 flex items-center gap-2 text-xl font-bold">
                <span className={cx("size-3 rounded-full", presence === "Available" ? "bg-emerald-500" : presence === "Busy" ? "bg-amber-500" : "bg-stone-300")} />
                {presenceLabel[presence]}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={presence === "Available"}
              aria-label="Müsaitlik"
              disabled={presence === "Busy" || toggling}
              onClick={toggle}
              className={cx(
                "relative h-9 w-16 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                presence === "Available" ? "bg-emerald-500" : "bg-stone-300",
              )}
            >
              <span className={cx("absolute top-1 size-7 rounded-full bg-white shadow transition-all", presence === "Available" ? "left-8" : "left-1")} />
            </button>
          </div>
          <p className="mt-4 text-sm text-stone-500">
            {presence === "Available" && "Çağrı bekleniyor. Bir öğrenci soru sorduğunda 30 saniye içinde yanıt vermeniz gerekir."}
            {presence === "Offline" && "Çevrimdışısınız; çağrı almıyorsunuz."}
            {presence === "Busy" && "Bir çağrıda ya da oturumdasınız."}
          </p>
          {activeQuestion && (
            <Button className="mt-4" onClick={() => navigate(`/session/${activeQuestion}`)}>Oturuma dön</Button>
          )}
          {notice && <div className="mt-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>}
        </Card>

        <Card>
          <p className="text-sm text-stone-500">Puanınız</p>
          <p className="mt-1 text-3xl font-bold">{profile.ratingCount ? profile.ratingAverage.toFixed(1) : "–"}</p>
          <p className="text-xs text-stone-500">{profile.ratingCount} değerlendirme</p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {profile.expertises.map((e) => (
              <Badge key={e.id} tone="brand">
                {e.kind === "Mentorship" ? e.mentorshipField : `${e.level ? levelLabel[e.level] : ""} ${e.subject ?? ""}`}
              </Badge>
            ))}
          </div>
        </Card>
      </div>

      {offer && (
        <OfferDialog
          offer={offer}
          onClose={(n) => { setOffer(null); if (n) setNotice(n); }}
          onAccepted={(questionId) => navigate(`/session/${questionId}`)}
        />
      )}
    </div>
  );
}

function useCountdown(until: string): number {
  const end = parseUtc(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((end - Date.now()) / 1000)));
  useEffect(() => {
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250);
    return () => window.clearInterval(id);
  }, [end]);
  return left;
}

function OfferDialog({ offer, onClose, onAccepted }: {
  offer: IncomingOffer;
  onClose: (notice?: { tone: "amber" | "rose" | "sky"; text: string }) => void;
  onAccepted: (questionId: string) => void;
}) {
  const left = useCountdown(offer.expiresAt);
  const [busy, setBusy] = useState<"accept" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = 30;

  async function accept() {
    setBusy("accept");
    try {
      const q = await offerApi.accept(offer.offerId);
      onAccepted(q.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) onClose({ tone: "amber", text: "Bu çağrı artık geçerli değil." });
      else setError(errorMessage(err));
      setBusy(null);
    }
  }
  async function reject() {
    setBusy("reject");
    try {
      await offerApi.reject(offer.offerId);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) onClose();
      else { setError(errorMessage(err)); setBusy(null); }
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="offer-title">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="h-1.5 bg-stone-100">
          <div className="h-full bg-brand-600 transition-[width] duration-300" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-brand-700">Yeni soru</p>
              <h2 id="offer-title" className="text-xl font-bold text-stone-900">
                {offer.studentFirstName} · {levelLabel[offer.level]} {offer.grade}. sınıf
              </h2>
            </div>
            <span className={cx("text-3xl font-bold tabular-nums", left <= 10 ? "text-rose-600" : "text-stone-800")}>{left}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {offer.subject && <Badge tone="brand">{offer.subject}</Badge>}
            {offer.topicName && <Badge>{offer.topicName}</Badge>}
            {offer.difficulty != null && <Badge tone="sky">{difficultyLabel(offer.difficulty)}</Badge>}
            {offer.needsCaptions && <Badge tone="amber">Altyazı kullanıyor</Badge>}
          </div>
          <blockquote className="mt-4 max-h-48 overflow-y-auto rounded-lg bg-stone-50 p-4 text-stone-700">{offer.text}</blockquote>
          {offer.needsCaptions && (
            <p className="mt-3 text-sm text-amber-800">Bu öğrenci duyma engelli; görüşmede tane tane konuşmanız önemli.</p>
          )}
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button variant="secondary" loading={busy === "reject"} disabled={busy !== null || left === 0} onClick={reject}>Reddet</Button>
            <Button loading={busy === "accept"} disabled={busy !== null || left === 0} onClick={accept}>Kabul et</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
