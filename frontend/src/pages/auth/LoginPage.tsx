import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authApi } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/http";
import { homePathFor, useAuth } from "../../auth/AuthContext";
import { Alert, Button, Card, Field, Input } from "../../components/ui";
import { AuthShell } from "./AuthShell";

// Yalnızca yerel geliştirmede görünen hızlı giriş listesi (frontend-guide §8).
// Şifre burada yazılmaz: backend/src/EsitEgitim.Api/appsettings.Development.json → Seed.
const DEMO_ACCOUNTS = [
  ["elif.ogrenci@demo.local", "Öğrenci · 7. sınıf, altyazı"],
  ["emre.ogrenci@demo.local", "Öğrenci · 12. sınıf"],
  ["ayse.gonullu@demo.local", "Gönüllü · Matematik"],
  ["mehmet.gonullu@demo.local", "Gönüllü · Fizik/Fen"],
  ["can.bekleyen@demo.local", "Gönüllü · onay bekliyor"],
  ["admin@demo.local", "Yönetici"],
  ["bagisci@demo.local", "Bağışçı"],
] as const;

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await authApi.login({ email: email.trim(), password });
      signIn(res);
      navigate(from && from !== "/login" ? from : homePathFor(res.user), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "E-posta veya şifre hatalı." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <Card>
        <h1 className="text-xl font-bold text-stone-900">Giriş yap</h1>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {error && <Alert>{error}</Alert>}
          <Field label="E-posta">
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Şifre">
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" loading={busy} className="w-full">Giriş yap</Button>
        </form>
        <p className="mt-5 text-center text-sm text-stone-600">
          Hesabınız yok mu? <Link to="/register" className="font-semibold text-brand-700 hover:underline">Kayıt olun</Link>
        </p>
      </Card>

      {import.meta.env.DEV && (
        <details className="mt-6 rounded-xl bg-white/70 p-4 text-sm ring-1 ring-stone-200">
          <summary className="cursor-pointer font-medium text-stone-600">Demo hesaplar (yalnızca geliştirme)</summary>
          <p className="mt-2 text-xs text-stone-500">Şifre: backend <code>appsettings.Development.json</code> → <code>Seed</code>.</p>
          <ul className="mt-2 space-y-1">
            {DEMO_ACCOUNTS.map(([mail, desc]) => (
              <li key={mail}>
                <button type="button" onClick={() => setEmail(mail)} className="w-full rounded-md px-2 py-1 text-left hover:bg-stone-100">
                  <span className="font-mono text-xs text-stone-700">{mail}</span>
                  <span className="ml-2 text-xs text-stone-500">{desc}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </AuthShell>
  );
}
