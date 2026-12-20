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
  realtime/          SignalR bağlantısı, useHubEvent / useHubInvoke, useLiveRoom (canlı oda)
  components/        ui.tsx (Button, Field, Card...), Layout, gönüllü form alanları
  lib/               Türkçe etiketler, tarih biçimi, müfredat önbelleği, yardımcılar
  pages/
    auth/            Giriş, kayıt (Öğrenci / Gönüllü / Bağışçı)
    student/         Soru sor (anlık soru akışı), gönüllüleri incele, gönüllü profili
    volunteer/       Panel: onay durumu, müsaitlik anahtarı, gelen çağrı penceresi
    session/         Oturum odası: görüntü (Jitsi) + ortak dijital tahta + altyazı şeridi
    admin/           Gönüllü başvuruları: onayla / reddet / askıya al
    donor/           Karşılama (bağış ekranları backend'i bekliyor)
    ProfilePages.tsx Öğrenci ve gönüllü profil düzenleme
```

## Rotalar

Sayfa haritası `docs/frontend-guide.md` §6 ile aynı.

| Yol | Rol | Ekran |
|---|---|---|
| `/login`, `/register` | misafir | Giriş, kayıt |
| `/student` | Student | Soru sor + puanlama hatırlatması, sıradaki randevu, yaklaşan dersler |
| `/student/lessons` | Student | Açık dersler, derslerim |
| `/student/volunteers`, `/student/volunteers/:id` | Student | Gönüllüler, profil + yorumlar + [Birebir ders iste] / [Mentorluk görüşmesi iste] |
| `/student/requests` | Student | Birebir isteklerim ve randevularım (karşı teklif) |
| `/student/solve` | Student | Fotoğrafla soru çöz (yapay zeka; okunan metni düzeltip tekrar çözdürme, gönüllüye sorma) |
| `/student/mentor` | Student | Yapay zeka kariyer mentoru (Markdown + formül cevaplar) |
| `/student/needs` | Student | İhtiyaç ilanlarım |
| `/student/profile` | Student | Profil |
| `/volunteer` | Volunteer | Panel: müsaitlik, gelen çağrı, yanıt bekleyen istekler, bugünkü randevu/dersler |
| `/volunteer/lessons` | Volunteer | Ders aç, derslerim (başlat / iptal / bitir) |
| `/volunteer/requests` | Volunteer | Gelen istekler ve randevular |
| `/volunteer/profile` | Volunteer | Profil + değerlendirmelerim |
| `/session/:sessionId` | Student, Volunteer | Oturum odası (anlık soru, randevu, açık ders) |
| `/donor`, `/donor/pledges` | Donor | İhtiyaç ilanları, taahhütlerim |
| `/admin`, `/admin/complaints`, `/admin/needs` | Admin | Başvurular, şikâyetler, ilan denetimi |
| `/complaints` | Student, Volunteer, Donor | Şikâyetlerim |

Her sayfada çalışanlar (`components/LiveNotices.tsx`): SignalR bildirimleri toast olarak gösterilir (ders başladı, yeni istek/karşı teklif, bağış sözü), öğrenci ve gönüllüde "Devam eden oturumunuz var → Odaya dön" bandı.

## Kurallar

- Yalnızca `frontend/` klasöründe değişiklik yapın.
- Backend'de olmayan endpoint veya alan uydurmayın. Ekranı mock veriyle yapıp kodda `// TODO(backend): ...` ile işaretleyin. Kullanıcıya görünen yerde `<ComingSoon>` rozetini kullanın.
- Hata mesajı için `errorMessage(err)` fonksiyonunu kullanın. Form alanı hataları için `err.field("Grade")` kullanılır; eşleşme büyük/küçük harf duyarsızdır.
- Zamanlar UTC gelir, `parseUtc()` / `formatDateTime()` ile gösterin.

## Dijital tahta

`components/Whiteboard.tsx` + `realtime/useLiveRoom.ts`. Oda SignalR üzerinden çalışır (`JoinSession`, `DrawWhiteboard`, `SetDrawPermission`, `whiteboardOp`, `roomMembers`, `drawPermissionChanged`).

- Eğitmen her zaman yazar. Öğrenci yalnızca izler, eğitmen "Kalem ver" derse o da yazabilir.
- Araçlar: kalem, çizgi, ok, dikdörtgen, elips, yazı, formül (LaTeX, KaTeX ile), silgi, geri al. Temizle yalnızca eğitmende.
- Koordinatlar 0-1 arası, tahta oranı sabittir (16:10). Kalınlık ve yazı boyutu tahta genişliğinin 1/1000'i cinsindendir. Böylece farklı ekranlarda aynı görünür.
- Kalem çizgisi çizilirken 100 ms'de bir aynı `id` ile gönderilir, karşı taraf canlı görür. Uzun çizgi 16 KB sınırını aşmasın diye parçalara bölünür.
- Odaya geç giren ya da sayfayı yenileyen kişi tahtanın son halini `JoinSession` anlık görüntüsünden alır.

## Görüntü ve altyazı

- **Görüntü:** `components/JitsiFrame.tsx`, Jitsi IFrame API ile çalışır. Ekrandan çıkarken `hangup` + `dispose` çağrılır, böylece odada "hayalet" katılımcı kalmaz. Not: meet.jit.si sayfaya gömülü görüşmeleri 5 dakikayla sınırlıyor. Uzun demo için JaaS (8x8.vc) gibi bir alternatif gerekebilir. `meetingUrl`'ü backend üretiyor.
- **Altyazı:** Altyazı isteyen bir öğrenci varsa (`captionsEnabled`) eğitmenin tarayıcısı konuşmayı Web Speech API ile metne çevirir (`lib/useSpeechCaptions.ts`, `tr-TR`, yalnızca Chrome/Edge) ve `SendCaption` ile odaya yollar. Ara sonuçlar 300 ms'de bir gönderilir. Öğrencide büyük, yüksek kontrastlı şerit gösterilir, ara sonuç sarı renktedir.
- **Konuşma hızı uyarısı:** `paceWarning` gelince eğitmenin ekranının üstünde 5 sn'lik sarı bant çıkar.

## Yapay zeka cevapları

- `components/Markdown.tsx`: react-markdown + remark-gfm (tablo, liste) + remark-math/rehype-katex (`$formül$`). Ham HTML işlenmez. Mentor sohbeti ve çözüm ekranı bunu kullanır.
- `package.json` içindeki `overrides.katex`, alt paketlerin eski (güvenlik uyarılı) KaTeX yerine projedeki güncel sürümü kullanmasını sağlar.
- Fotoğrafla çöz: fotoğraf tarayıcıda küçültülür (`lib/resizeImage.ts`, uzun kenar ≤1600 px, JPEG), `multipart/form-data` ile gönderilir.

## Bilinen eksikler (`TODO(backend)`)

- `/api/solver/photo` ve `/api/solver/text` henüz yok. Geliştirmede uç 404 dönerse örnek cevap gösterilir ("Örnek cevap" uyarısıyla); uç yayına girince gerçek cevap kendiliğinden gelir (`api/endpoints.ts → solverApi`).

- Bağış ekranlarından şikâyet açılamıyor: `Need`/`Pledge` içinde karşı tarafın kullanıcı Id'si yok.
- meet.jit.si sayfaya gömülü görüşmeyi 5 dakikayla sınırlıyor; uzun demo için JaaS gibi bir alternatif gerekebilir.
