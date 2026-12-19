// Bağışçı: şimdilik yalnızca karşılama ekranı (frontend-guide §1, §7).
// TODO(backend): bağış / ihtiyaç listesi endpoint'leri (adım 6). Hazır olunca gerçek veriye bağlanacak.
import { useAuth } from "../../auth/AuthContext";
import { Card, ComingSoon, PageHeader } from "../../components/ui";

export function DonorHome() {
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`Hoş geldiniz ${user?.fullName.split(" ")[0] ?? ""}`} subtitle="Öğrencilerin eğitim ihtiyaçlarını burada göreceksiniz." />
      <Card className="text-center">
        <p className="text-stone-600">
          Öğrenciler kitap, kırtasiye ve benzeri ihtiyaçlarını listeleyecek; siz de dilediğinizi karşılayabileceksiniz.
          Platform yalnızca aracılık eder.
        </p>
        <div className="mt-4"><ComingSoon>ihtiyaç listesi</ComingSoon></div>
      </Card>
    </div>
  );
}
