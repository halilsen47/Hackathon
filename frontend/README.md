# Eşit Eğitim – Frontend (Vite + React + TypeScript + Tailwind)

Önce [`docs/frontend-guide.md`](../docs/frontend-guide.md) dosyasını okuyun. Endpoint'ler, tipler ve akışlar oradan gelir. Belge ile Swagger çelişirse Swagger doğrudur.

## Çalıştırma

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

- Backend'in `http://localhost:5031` adresinde çalışıyor olması gerekir (`backend/README.md`). Farklı bir adres için `.env.example` dosyasını `.env.local` olarak kopyalayıp `VITE_API_URL` değerini değiştirin.
- Port 5173'te sabittir, çünkü backend CORS ayarı bu porta izin veriyor.
- `npm run build`: tip kontrolü ve üretim derlemesi. `npm run lint`: oxlint.

Anlık soru akışını denemek için bir tarayıcıda `ayse.gonullu@demo.local` ile girip müsait olun. Gizli pencerede `elif.ogrenci@demo.local` ile Matematik sorusu sorun.

## Klasör yapısı

```
src/
  api/
    types.ts         Backend tipleri (frontend-guide §3, birebir)
    http.ts          fetch sarmalayıcı: token, ProblemDetails hataları, 401 → çıkış, UTC tarih
    endpoints.ts     Tüm endpoint fonksiyonları (frontend-guide §4)
  auth/              AuthContext (giriş/çıkış, /me), rol korumalı rotalar
  realtime/          SignalR bağlantısı + useHubEvent("questionOffered", ...) kancası
  components/        ui.tsx (Button, Field, Card...), Layout, gönüllü form alanları
  lib/               Türkçe etiketler, tarih biçimi, müfredat önbelleği, yardımcılar
  pages/
    auth/            Giriş, kayıt (Öğrenci / Gönüllü / Bağışçı)
    student/         Soru sor (anlık soru akışı), gönüllüleri incele, gönüllü profili
    volunteer/       Panel: onay durumu, müsaitlik anahtarı, gelen çağrı penceresi
    session/         Oturum odası: görüntü (Jitsi) + dijital tahta + altyazı şeridi
    admin/           Gönüllü başvuruları: onayla / reddet / askıya al
    donor/           Karşılama (bağış ekranları backend'i bekliyor)
    ProfilePages.tsx Öğrenci ve gönüllü profil düzenleme
```

## Rotalar

| Yol | Rol | Ekran |
|---|---|---|
| `/login`, `/register` | misafir | Giriş, kayıt |
| `/student` | Student | Soru sor ve durumunu izle |
| `/student/volunteers`, `/student/volunteers/:id` | Student | Gönüllü listesi ve profili |
| `/student/profile` | Student | Profil |
| `/volunteer`, `/volunteer/profile` | Volunteer | Panel, profil |
| `/session/:questionId` | Student, Volunteer | Oturum odası |
| `/admin` | Admin | Gönüllü başvuruları |
| `/donor` | Donor | Karşılama |

## Kurallar

- Yalnızca `frontend/` klasöründe değişiklik yapın.
- Backend'de olmayan endpoint veya alan uydurmayın. Ekranı mock veriyle yapıp kodda `// TODO(backend): ...` ile işaretleyin. Kullanıcıya görünen yerde `<ComingSoon>` rozetini kullanın.
- Hata mesajı için `errorMessage(err)` fonksiyonunu kullanın. Form alanı hataları için `err.field("Grade")` kullanılır; eşleşme büyük/küçük harf duyarsızdır.
- Zamanlar UTC gelir, `parseUtc()` / `formatDateTime()` ile gösterin.

## Bekleyen backend işleri (`TODO(backend)`)

- Canlı altyazı ve "daha yavaş konuşun" uyarısı. Oturum odasındaki altyazı şeridi hazır.
- Dijital tahtanın karşı tarafa yansıması. Tahta şu an yalnızca yerel çalışıyor.
- Oturum sonu puanlama, birebir talep ve karşı teklif, rezervasyon, açık dersler, bağış ve şikayet ekranları.
- Gönüllünün aktif oturumunu döndüren bir endpoint yok. "Oturuma dön" bağlantısı şimdilik tarayıcıda tutulan soru Id'siyle çalışıyor.
