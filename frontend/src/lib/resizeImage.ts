// Fotoğrafı göndermeden önce tarayıcıda küçültür: uzun kenar en fazla maxSide piksel, JPEG.
// Telefon fotoğrafları 4-10 MB olabilir; küçültünce hem 5 MB sınırına girer hem yükleme hızlanır.
// createImageBitmap ile telefonun dönüş bilgisi (EXIF yönü) uygulanır, fotoğraf yan yatmaz.

export class ImageReadError extends Error {}

export async function resizeImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Ör. bazı tarayıcılar iPhone'un HEIC biçimini açamaz.
    throw new ImageReadError("Bu fotoğraf açılamadı. JPEG veya PNG biçiminde bir fotoğraf deneyin.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageReadError("Fotoğraf işlenemedi.");
  ctx.fillStyle = "#fff"; // saydam PNG siyah olmasın
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new ImageReadError("Fotoğraf işlenemedi.");
  return blob;
}
