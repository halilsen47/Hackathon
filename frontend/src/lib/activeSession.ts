// Gönüllünün kabul ettiği çağrının soru Id'si; sayfa yenilenince "Oturuma dön" için.
// TODO(backend): eğitmenin aktif oturumunu döndüren bir endpoint yok; şimdilik tarayıcıda tutuluyor.
const KEY = "esit.activeQuestion";

export function getActiveSession(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function setActiveSession(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch { /* gizli mod vb. */ }
}
