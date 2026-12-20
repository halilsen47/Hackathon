// Tanıtım sayfası: giriş yapmamış ziyaretçinin ilk gördüğü ekran ("/").
// Animasyonlar yalnızca CSS (index.css → "Tanıtım sayfası animasyonları"); hareket azaltma tercihinde kapanır.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../components/Layout";
import { cx } from "../lib/cx";

const WORDS = ["matematik", "fizik", "Türkçe", "kimya", "kariyer", "fen bilimleri"];

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-stone-50 text-stone-800">
      <Nav />
      <Hero />
      <Features />
      <HowItWorks />
      <Roles />
      <Inclusion />
      <FinalCta />
      <footer className="border-t border-stone-200 py-8 text-center text-sm text-stone-500">
        Eşit Eğitim · Eğitimde fırsat eşitliği için gönüllülerle birlikte.
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------- üst menü

function Nav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={cx(
      "fixed inset-x-0 top-0 z-40 transition-all duration-300",
      scrolled ? "bg-white/85 shadow-sm ring-1 ring-stone-200 backdrop-blur" : "bg-transparent",
    )}>
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link to="/" aria-label="Eşit Eğitim ana sayfa"><Logo /></Link>
        <nav className="hidden gap-5 text-sm font-medium text-stone-600 md:flex">
          <a href="#ozellikler" className="hover:text-brand-700">Neler var?</a>
          <a href="#nasil" className="hover:text-brand-700">Nasıl çalışır?</a>
          <a href="#kimler" className="hover:text-brand-700">Kimler için?</a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100">Giriş yap</Link>
          <Link to="/register" className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800 hover:shadow-md">Kayıt ol</Link>
        </div>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------- giriş bölümü

function Hero() {
  return (
    <section className="relative isolate px-4 pt-32 pb-20 md:pt-40">
      {/* Yüzen renkli lekeler */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="landing-blob absolute -top-24 -left-24 size-96 rounded-full bg-brand-200/70 blur-3xl" />
        <div className="landing-blob landing-blob-2 absolute top-20 right-[-6rem] size-[28rem] rounded-full bg-amber-200/60 blur-3xl" />
        <div className="landing-blob landing-blob-3 absolute bottom-[-8rem] left-1/3 size-96 rounded-full bg-sky-200/60 blur-3xl" />
        <div className="landing-grid absolute inset-0" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="landing-rise inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-sm font-medium text-brand-800 shadow-sm ring-1 ring-brand-100">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            Gönüllü eğitmenler şu an çevrimiçi
          </p>
          <h1 className="landing-rise landing-delay-1 mt-5 text-4xl font-extrabold leading-tight tracking-tight text-stone-900 md:text-6xl">
            Takıldığın her{" "}
            <RotatingWord />
            <br />
            sorusu için <span className="landing-gradient-text">yanında biri var.</span>
          </h1>
          <p className="landing-rise landing-delay-2 mt-5 max-w-xl text-lg text-stone-600">
            Sorunu yaz ya da fotoğrafını çek. Yapay zeka saniyeler içinde adım adım çözsün; anlamadığın yerde
            seni uygun gönüllü eğitmenle canlı görüşmede buluşturalım. Ücretsiz, her yerden.
          </p>
          <div className="landing-rise landing-delay-3 mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="group inline-flex items-center gap-2 rounded-xl bg-brand-700 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-brand-700/25 transition hover:-translate-y-0.5 hover:bg-brand-800">
              Hemen başla
              <span className="transition group-hover:translate-x-1" aria-hidden>→</span>
            </Link>
            <Link to="/register" state={{ role: "Volunteer" }} className="inline-flex items-center rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-stone-800 shadow-sm ring-1 ring-stone-200 transition hover:-translate-y-0.5 hover:ring-brand-300">
              Gönüllü ol
            </Link>
          </div>
          <p className="landing-rise landing-delay-4 mt-4 text-sm text-stone-500">
            Zaten hesabın var mı? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Giriş yap</Link>
          </p>
        </div>

        <HeroDemo />
      </div>
    </section>
  );
}

/** Başlıktaki dönen ders adı. */
function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => (x + 1) % WORDS.length), 2200);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="relative inline-block min-w-[6ch] text-brand-700">
      <span key={i} className="landing-word inline-block">{WORDS[i]}</span>
    </span>
  );
}

/** Sağdaki canlı akış: fotoğraf → yapay zeka çözümü → eğitmen bağlandı (döngüyle). */
function HeroDemo() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((s) => (s + 1) % 4), 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="landing-rise landing-delay-2 relative mx-auto w-full max-w-md">
      <div className="landing-float rounded-3xl bg-white p-5 shadow-2xl shadow-stone-900/10 ring-1 ring-stone-200">
        <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
          <span className="size-2.5 rounded-full bg-rose-300" />
          <span className="size-2.5 rounded-full bg-amber-300" />
          <span className="size-2.5 rounded-full bg-emerald-300" />
          <span className="ml-2 text-xs font-medium text-stone-400">Soru sor</span>
        </div>

        {/* 1. Öğrencinin sorusu */}
        <div className="mt-4 flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-700 px-4 py-3 text-sm text-white">
            <div className="mb-2 grid h-20 place-items-center rounded-lg bg-white/15">
              <svg viewBox="0 0 120 60" className="h-14 w-28" aria-hidden>
                <rect x="2" y="2" width="116" height="56" rx="6" fill="#e0f2fe" />
                <circle cx="58" cy="30" r="20" fill="#fbcfe8" />
                <circle cx="78" cy="26" r="12" fill="#bbf7d0" />
                <path d="M6 22 L60 22 L92 30" stroke="#db2777" strokeWidth="2.5" fill="none" />
              </svg>
            </div>
            Kırıcılık indisleri arasındaki ilişki nasıl? 🤔
          </div>
        </div>

        {/* 2. Yapay zeka çözüyor / çözdü */}
        <div className={cx("mt-3 transition-all duration-500", step >= 1 ? "opacity-100" : "translate-y-2 opacity-0")}>
          <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-stone-100 px-4 py-3 text-sm text-stone-700">
            <p className="mb-1 text-xs font-semibold text-brand-700">✨ Yapay zeka</p>
            {step === 1 ? (
              <span className="inline-flex gap-1" aria-label="yazıyor">
                <span className="landing-dot size-2 rounded-full bg-stone-400" />
                <span className="landing-dot landing-delay-1 size-2 rounded-full bg-stone-400" />
                <span className="landing-dot landing-delay-2 size-2 rounded-full bg-stone-400" />
              </span>
            ) : (
              <>
                Işın n₁'den n₂'ye kırılmadan geçmiş: <b>n₁ = n₂</b>. n₃'e girerken normalden uzaklaşmış: <b>n₂ &gt; n₃</b>.
                <span className="mt-1 block font-semibold text-emerald-700">Cevap: n₁ = n₂ &gt; n₃</span>
              </>
            )}
          </div>
        </div>

        {/* 3. Eğitmen bağlandı */}
        <div className={cx("mt-3 transition-all duration-500", step >= 3 ? "opacity-100" : "translate-y-2 opacity-0")}>
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200">
            <span className="grid size-10 place-items-center rounded-full bg-emerald-600 font-bold text-white">M</span>
            <div className="text-sm">
              <p className="font-semibold text-emerald-900">Fizik eğitmeni bağlandı</p>
              <p className="text-emerald-700">Görüntülü görüşme · tahta · altyazı</p>
            </div>
            <span className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Katıl</span>
          </div>
        </div>
        <div className={cx("mt-3 text-center text-xs text-stone-400 transition-opacity", step === 2 ? "opacity-100" : "opacity-0")}>
          Hâlâ anlamadın mı? Uygun eğitmen aranıyor…
        </div>
      </div>

      {/* Süs rozetleri */}
      <div className="landing-float-slow absolute -left-6 top-10 hidden rounded-2xl bg-white px-3 py-2 text-sm font-semibold shadow-lg ring-1 ring-stone-200 sm:block">
        📷 Fotoğrafla sor
      </div>
      <div className="landing-float-slow landing-delay-2 absolute -right-4 bottom-16 hidden rounded-2xl bg-white px-3 py-2 text-sm font-semibold shadow-lg ring-1 ring-stone-200 sm:block">
        🎧 Canlı altyazı
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- bölümler

/** Ekrana girince yumuşakça beliren kapsayıcı. */
function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cx("transition-all duration-700 ease-out motion-reduce:transition-none", shown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100", className)}
    >
      {children}
    </div>
  );
}

function SectionTitle({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-stone-900 md:text-4xl">{title}</h2>
      {text && <p className="mt-3 text-stone-600">{text}</p>}
    </Reveal>
  );
}

const FEATURES = [
  { icon: "✨", title: "Yapay zekaya çözdür", text: "Sorunun fotoğrafını çek; yapay zeka okusun, seviyene uygun adım adım çözsün." },
  { icon: "🤝", title: "Anında gönüllü eğitmen", text: "Sorunun konusu analiz edilir, o derste müsait en uygun eğitmene çağrı düşer." },
  { icon: "🎥", title: "Canlı ders odası", text: "Görüntülü görüşme, ortak dijital tahta ve formül desteği tek ekranda." },
  { icon: "🧭", title: "Kariyer mentoru", text: "Hangi bölüm sana uygun? Yapay zeka rehberine sor, alanında çalışan mentorlarla görüş." },
  { icon: "📅", title: "Birebir ve açık dersler", text: "Gönüllüden randevu iste ya da açılan grup derslerine katıl." },
  { icon: "🎒", title: "İhtiyaç ve bağış", text: "Kitap, tablet ya da kırtasiye ihtiyacını paylaş; bağışçılar destek olsun." },
];

function Features() {
  return (
    <section id="ozellikler" className="scroll-mt-20 px-4 py-20">
      <SectionTitle eyebrow="Neler var?" title="Öğrenmenin önündeki engelleri kaldırıyoruz" text="Nerede yaşarsan yaşa, imkânın ne olursa olsun: soru sormak ve yardım almak herkesin hakkı." />
      <div className="mx-auto mt-12 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <Reveal key={f.title} delay={i * 80}>
            <div className="group h-full rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200 transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:ring-brand-200">
              <div className="grid size-12 place-items-center rounded-xl bg-brand-50 text-2xl transition duration-300 group-hover:scale-110 group-hover:rotate-6">{f.icon}</div>
              <h3 className="mt-4 text-lg font-bold text-stone-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{f.text}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

const STEPS = [
  { n: "1", title: "Sorunu paylaş", text: "Yaz ya da fotoğrafını çek. İkisini birlikte de gönderebilirsin." },
  { n: "2", title: "Yapay zeka çözsün", text: "Adım adım açıklamalı çözüm saniyeler içinde gelir." },
  { n: "3", title: "Eğitmenle görüş", text: "Anlamadığın yerde tek tıkla, sorunun dersinden gönüllü bir eğitmenle canlı görüş." },
];

function HowItWorks() {
  return (
    <section id="nasil" className="scroll-mt-20 bg-white px-4 py-20">
      <SectionTitle eyebrow="Nasıl çalışır?" title="Üç adımda yardım" />
      <div className="relative mx-auto mt-14 grid max-w-5xl gap-10 md:grid-cols-3">
        <div aria-hidden className="landing-line absolute top-7 right-[16%] left-[16%] hidden h-0.5 md:block" />
        {STEPS.map((s, i) => (
          <Reveal key={s.n} delay={i * 150} className="relative text-center">
            <div className="landing-pop mx-auto grid size-14 place-items-center rounded-full bg-brand-700 text-xl font-bold text-white shadow-lg shadow-brand-700/30 ring-8 ring-white">
              {s.n}
            </div>
            <h3 className="mt-4 text-lg font-bold text-stone-900">{s.title}</h3>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-stone-600">{s.text}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

const ROLES = [
  { icon: "🎓", title: "Öğrenci", text: "İlkokuldan liseye, takıldığın her soruda yardım al.", cta: "Öğrenci olarak katıl", role: "Student", tone: "from-brand-500 to-brand-700" },
  { icon: "🧑‍🏫", title: "Gönüllü eğitmen", text: "Haftada birkaç saatini ayır, bir öğrencinin hayatına dokun.", cta: "Gönüllü ol", role: "Volunteer", tone: "from-amber-400 to-orange-500" },
  { icon: "💝", title: "Bağışçı", text: "Öğrencilerin kitap, tablet ve kırtasiye ihtiyaçlarına destek ol.", cta: "Bağışçı ol", role: "Donor", tone: "from-rose-400 to-pink-600" },
];

function Roles() {
  return (
    <section id="kimler" className="scroll-mt-20 px-4 py-20">
      <SectionTitle eyebrow="Kimler için?" title="Herkesin katkısıyla eşit eğitim" />
      <div className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-3">
        {ROLES.map((r, i) => (
          <Reveal key={r.title} delay={i * 120}>
            <div className="group relative h-full overflow-hidden rounded-3xl bg-white p-7 shadow-sm ring-1 ring-stone-200 transition duration-300 hover:-translate-y-1.5 hover:shadow-2xl">
              <div className={cx("absolute -top-16 -right-16 size-40 rounded-full bg-gradient-to-br opacity-15 transition-transform duration-500 group-hover:scale-150", r.tone)} />
              <div className="text-4xl">{r.icon}</div>
              <h3 className="mt-4 text-xl font-bold text-stone-900">{r.title}</h3>
              <p className="mt-2 text-sm text-stone-600">{r.text}</p>
              <Link to="/register" state={{ role: r.role }} className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                {r.cta} <span className="transition group-hover:translate-x-1" aria-hidden>→</span>
              </Link>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Inclusion() {
  const items = [
    ["🎧", "Duyma engelli öğrencilere canlı altyazı"],
    ["📱", "Telefondan, düşük bağlantıyla da çalışır"],
    ["🔒", "Fotoğraf ve bilgilerin yalnızca eğitmeninle paylaşılır"],
    ["⭐", "Puanlama ve şikâyet sistemiyle güvenli ortam"],
  ];
  return (
    <section className="px-4 pb-20">
      <Reveal className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 to-brand-900 p-8 text-white shadow-xl md:p-12">
        <h2 className="text-2xl font-extrabold md:text-3xl">Kimse geride kalmasın diye</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {items.map(([icon, text], i) => (
            <Reveal key={text} delay={i * 100}>
              <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15">
                <span className="text-2xl">{icon}</span>
                <span className="font-medium">{text}</span>
              </div>
            </Reveal>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="px-4 pb-24 text-center">
      <Reveal>
        <h2 className="text-3xl font-extrabold tracking-tight text-stone-900 md:text-4xl">İlk sorunu şimdi sor.</h2>
        <p className="mt-3 text-stone-600">Kayıt olmak bir dakika sürer, kullanmak tamamen ücretsiz.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/register" className="landing-pulse rounded-xl bg-brand-700 px-7 py-3.5 font-semibold text-white shadow-lg shadow-brand-700/25 transition hover:bg-brand-800">Kayıt ol</Link>
          <Link to="/login" className="rounded-xl bg-white px-7 py-3.5 font-semibold text-stone-800 shadow-sm ring-1 ring-stone-200 transition hover:ring-brand-300">Giriş yap</Link>
        </div>
      </Reveal>
    </section>
  );
}
