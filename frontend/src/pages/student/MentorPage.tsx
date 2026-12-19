// Yapay zeka kariyer mentoru (frontend-guide §7.8). Sohbet geçmişini frontend tutar (sessionStorage).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { mentorApi, volunteerApi } from "../../api/endpoints";
import { errorMessage } from "../../api/http";
import type { MentorChatMessage, MentorChatReply, MentorSuggestion, VolunteerPublic } from "../../api/types";
import { Alert, Badge, Button, PageHeader, Textarea } from "../../components/ui";
import { cx } from "../../lib/cx";
import { RequestDialog } from "../RequestsPages";

interface Turn { message: MentorChatMessage; reply?: MentorChatReply }

const STORE = "esit.mentorChat";
const EXAMPLES = ["Hangi bölüm bana uygun?", "Bilgisayar mühendisliği nasıl bir bölüm?", "Sayısal mı eşit ağırlık mı seçmeliyim?"];

function loadTurns(): Turn[] {
  try { return JSON.parse(sessionStorage.getItem(STORE) ?? "[]") as Turn[]; } catch { return []; }
}

export function MentorPage() {
  const [turns, setTurns] = useState<Turn[]>(loadTurns);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<VolunteerPublic | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(STORE, JSON.stringify(turns)); } catch { /* yok say */ }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, busy]);

  async function send(content: string) {
    const msg = content.trim().slice(0, 1000);
    if (!msg || busy) return;
    const next = [...turns, { message: { role: "user" as const, content: msg } }];
    setTurns(next);
    setText("");
    setBusy(true);
    setError(null);
    try {
      // Her gönderimde son 20 mesaj; son mesaj "user".
      const reply = await mentorApi.chat({ messages: next.map((t) => t.message).slice(-20) });
      setTurns([...next, { message: { role: "assistant", content: reply.reply }, reply }]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };

  async function openRequest(m: MentorSuggestion) {
    try { setRequest(await volunteerApi.get(m.volunteerId)); } catch (err) { setError(errorMessage(err)); }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <PageHeader
        title="Kariyer mentoru"
        subtitle="Bölüm ve meslek seçimi hakkında yapay zekaya danış; sana uygun gönüllü mentorlarla tanıştırsın."
        actions={turns.length > 0 && <Button variant="ghost" onClick={() => { setTurns([]); setError(null); }}>Yeni sohbet</Button>}
      />

      <div className="flex-1 space-y-4">
        {turns.length === 0 && (
          <div className="rounded-2xl bg-white p-6 text-center ring-1 ring-stone-200">
            <div className="text-4xl">🧭</div>
            <p className="mt-2 font-semibold text-stone-800">Merak ettiğin bir şey var mı?</p>
            <p className="text-sm text-stone-500">İlgi alanlarını profilinde yazarsan öneriler daha isabetli olur.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((q) => <button key={q} onClick={() => send(q)} className="rounded-full bg-brand-50 px-3 py-1.5 text-sm text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100">{q}</button>)}
            </div>
          </div>
        )}

        {turns.map((t, i) => (
          <div key={i} className={cx("flex", t.message.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[85%] space-y-3", t.message.role === "user" && "text-right")}>
              <div className={cx("inline-block whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-left", t.message.role === "user" ? "bg-brand-700 text-white" : "bg-white text-stone-800 ring-1 ring-stone-200")}>
                {t.message.content}
              </div>
              {t.reply && <ReplyExtras reply={t.reply} onRequest={openRequest} />}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-sm text-stone-500">
            <span className="flex gap-1">{[0, 1, 2].map((d) => <span key={d} className="size-2 animate-bounce rounded-full bg-stone-400" style={{ animationDelay: `${d * 150}ms` }} />)}</span>
            Mentor yazıyor…
          </div>
        )}
        {error && <Alert>{error}</Alert>}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="sticky bottom-4 mt-6 flex gap-2 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-stone-200">
        <Textarea
          aria-label="Mesajın"
          className="!min-h-11 flex-1 resize-none border-0 shadow-none focus:ring-0"
          rows={1}
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
          placeholder="Örn. Bilgisayarı seviyorum, hangi bölümü seçmeliyim?"
        />
        <Button type="submit" disabled={busy || !text.trim()}>Gönder</Button>
      </form>

      {request && <RequestDialog target={request} kind="Mentorship" onClose={() => setRequest(null)} />}
    </div>
  );
}

function ReplyExtras({ reply, onRequest }: { reply: MentorChatReply; onRequest: (m: MentorSuggestion) => void }) {
  return (
    <>
      {reply.source === "backend" && <p className="text-xs text-stone-500">Yapay zeka mentoru şu an çevrimdışı, basit öneriler gösteriliyor.</p>}
      {reply.suggestedFields.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{reply.suggestedFields.map((f) => <Badge key={f} tone="sky">{f}</Badge>)}</div>
      )}
      {reply.suggestedMentors.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {reply.suggestedMentors.map((m) => (
            <div key={m.volunteerId} className="rounded-xl bg-white p-3 text-left text-sm ring-1 ring-stone-200">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-stone-900">{m.fullName}</p>
                  <p className="text-xs text-stone-500">{m.department}{m.university && ` · ${m.university}`}</p>
                </div>
                {m.presence === "Available" && <Badge tone="green">Müsait</Badge>}
              </div>
              <p className="mt-1 text-xs text-stone-600">Neden: {m.field}{m.ratingCount > 0 && ` · ★ ${m.ratingAverage.toFixed(1)}`}</p>
              <div className="mt-2 flex gap-2">
                <Link to={`/student/volunteers/${m.volunteerId}`} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">Profili gör</Link>
                <button onClick={() => onRequest(m)} className="rounded-lg bg-brand-700 px-2 py-1 text-xs font-semibold text-white">Mentorluk görüşmesi iste</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
