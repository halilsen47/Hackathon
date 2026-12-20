import base64
import json
import os
import httpx
from app.gemini_client import generate_solve_json

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3:8b")
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB

SOLVE_SYSTEM_PROMPT = """Sen T?rkiye m?fredat?na hakim, sab?rl? ve a??klay?c? bir e?itim asistan?s?n.
??rencinin g?nderdi?i foto?raf? ve/veya soruyu incele.

Kurallar:
1. E?er foto?raf varsa ?nce soruyu eksiksiz oku ve 'recognizedText' alan?na yaz. Foto?raf yoksa 'recognizedText' alan?n? bo? string ("") b?rak.
2. E?er foto?raf a??r? bulan?k, karanl?k, kesik veya okunamaz durumdaysa:
   - recognizedText: ""
   - subject: null
   - answer: ""
   - explanation: "Foto?raf net de?il, soruyu daha ayd?nl?k ve net bir ?ekilde tekrar ?eker misin?"
   - confident: false
   d?nd?r.
3. Soruyu ??rencinin s?n?f seviyesine uygun, ad?m ad?m ve nedenlerini a??klayarak ??z.
4. 'explanation' alan?nda Markdown ve matematik/fizik form?lleri i?in $...$ (sat?r i?i) veya $$...$$ (blok) LaTeX kullan.
5. 'answer' alan? k?sa ve net olsun (?r. "C ??kk?", "12 m/s", "x = 5").
6. ??z?mden emin de?ilsen 'confident' de?erini false yap ve belirsizli?i a??k?a belirt.

Sadece a?a??daki JSON format?nda yan?t ver:
{
  "recognizedText": "...",
  "subject": "Matematik | Fizik | Kimya | Biyoloji | T?rk?e | Tarih | Co?rafya | Geometri | null",
  "answer": "...",
  "explanation": "...",
  "confident": true
}"""

async def _solve_with_ollama(text: str, level_info: str) -> dict:
    prompt = f"{SOLVE_SYSTEM_PROMPT}\n\n??renci Seviyesi: {level_info}\nSoru: {text}"
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "format": "json",
                "stream": False,
                "options": {"temperature": 0.2, "num_predict": 2048},
            },
        )
        resp.raise_for_status()
        raw = resp.json().get("response", "{}")
        return json.loads(raw)

async def solve_question(req: dict) -> dict:
    image_b64 = (req.get("imageBase64") or "").strip()
    mime_type = (req.get("mimeType") or "image/jpeg").strip()
    text = (req.get("text") or "").strip()
    student = req.get("student") or {}

    # Gizlilik: Sadece seviye ve s?n?f bilgisi al?n?r, ad/kimlik kesinlikle kullan?lmaz
    level = student.get("level") or "Genel"
    grade = student.get("grade")
    level_info = f"{level} {grade}. s?n?f" if grade else str(level)

    image_bytes = None
    if image_b64:
        if "," in image_b64 and image_b64.startswith("data:"):
            image_b64 = image_b64.split(",", 1)[1]
        try:
            image_bytes = base64.b64decode(image_b64)
        except Exception:
            return {
                "recognizedText": "",
                "subject": None,
                "answer": "",
                "explanation": "G?nderilen g?rsel verisi okunamad?, l?tfen tekrar y?kler misin?",
                "confident": False,
                "source": "fallback",
            }
        if len(image_bytes) > MAX_IMAGE_BYTES:
            return {
                "recognizedText": "",
                "subject": None,
                "answer": "",
                "explanation": "Foto?raf boyutu 5 MB s?n?r?n? a??yor, daha k???k bir g?rsel y?kler misin?",
                "confident": False,
                "source": "fallback",
            }

    if not image_bytes and not text:
        return {
            "recognizedText": "",
            "subject": None,
            "answer": "",
            "explanation": "??zebilmem i?in bir soru metni yazmal? veya soru foto?raf? y?klemelisin.",
            "confident": False,
            "source": "fallback",
        }

    user_prompt = f"??renci Seviyesi: {level_info}\n"
    if text:
        user_prompt += f"??rencinin Notu / Soru Metni: {text}\n"
    else:
        user_prompt += "G?rseldeki soruyu oku ve ad?m ad?m ??z.\n"

    # 1. ?ncelik: Gemini
    try:
        data = generate_solve_json(
            system_prompt=SOLVE_SYSTEM_PROMPT,
            text_prompt=user_prompt,
            image_bytes=image_bytes,
            mime_type=mime_type,
        )
        return {
            "recognizedText": str(data.get("recognizedText") or ""),
            "subject": data.get("subject"),
            "answer": str(data.get("answer") or ""),
            "explanation": str(data.get("explanation") or ""),
            "confident": bool(data.get("confident", True)),
            "source": "gemini",
        }
    except Exception as e:
        print(f"[solve] Gemini hatas?, yede?e ge?iliyor: {e}")

    # 2. Yedek: Metin varsa yerel qwen3:8b
    if text:
        try:
            data = await _solve_with_ollama(text, level_info)
            return {
                "recognizedText": text,
                "subject": data.get("subject"),
                "answer": str(data.get("answer") or ""),
                "explanation": str(data.get("explanation") or ""),
                "confident": bool(data.get("confident", True)),
                "source": "llm",
            }
        except Exception as e:
            print(f"[solve] Ollama hatas?: {e}")

    # 3. Fallback: Sadece foto?raf varsa ve Gemini kapal?ysa
    return {
        "recognizedText": "",
        "subject": None,
        "answer": "",
        "explanation": "?u an foto?raf okuyam?yorum, soruyu metin olarak yazar m?s?n?",
        "confident": False,
        "source": "fallback",
    }
