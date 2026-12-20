import base64
import json
import os
import httpx
from app.gemini_client import generate_solve_json

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3:8b")
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB

SOLVE_SYSTEM_PROMPT = """Sen Türkiye müfredatına hakim, sabırlı ve açıklayıcı bir eğitim asistanısın.
Öğrencinin gönderdiği fotoğrafı ve/veya soruyu incele.

Kurallar:
1. Eğer fotoğraf varsa önce soruyu eksiksiz oku ve 'recognizedText' alanına yaz. Fotoğraf yoksa 'recognizedText' alanını boş string ("") bırak.
2. Eğer fotoğraf aşırı bulanık, karanlık, kesik veya okunamaz durumdaysa:
   - recognizedText: ""
   - subject: null
   - answer: ""
   - explanation: "Fotoğraf net değil, soruyu daha aydınlık ve net bir şekilde tekrar çeker misin?"
   - confident: false
   döndür.
3. Soruyu öğrencinin sınıf seviyesine uygun, adım adım ve nedenlerini açıklayarak çöz.
4. 'explanation' alanında Markdown ve matematik/fizik formülleri için $...$ (satır içi) veya $$...$$ (blok) LaTeX kullan.
5. 'answer' alanı kısa ve net olsun (ör. "C şıkkı", "12 m/s", "x = 5").
6. Çözümden emin değilsen 'confident' değerini false yap ve belirsizliği açıkça belirt.

Sadece aşağıdaki JSON formatında yanıt ver:
{
  "recognizedText": "...",
  "subject": "Matematik | Fizik | Kimya | Biyoloji | Türkçe | Tarih | Coğrafya | Geometri | null",
  "answer": "...",
  "explanation": "...",
  "confident": true
}"""

async def _solve_with_ollama(text: str, level_info: str) -> dict:
    prompt = f"{SOLVE_SYSTEM_PROMPT}\n\nÖğrenci Seviyesi: {level_info}\nSoru: {text}"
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

    # Gizlilik: Sadece seviye ve sınıf bilgisi alınır, ad/kimlik kesinlikle kullanılmaz
    level = student.get("level") or "Genel"
    grade = student.get("grade")
    level_info = f"{level} {grade}. sınıf" if grade else str(level)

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
                "explanation": "Gönderilen görsel verisi okunamadı, lütfen tekrar yükler misin?",
                "confident": False,
                "source": "fallback",
            }
        if len(image_bytes) > MAX_IMAGE_BYTES:
            return {
                "recognizedText": "",
                "subject": None,
                "answer": "",
                "explanation": "Fotoğraf boyutu 5 MB sınırını aşıyor, daha küçük bir görsel yükler misin?",
                "confident": False,
                "source": "fallback",
            }

    if not image_bytes and not text:
        return {
            "recognizedText": "",
            "subject": None,
            "answer": "",
            "explanation": "Çözebilmem için bir soru metni yazmalı veya soru fotoğrafı yüklemelisin.",
            "confident": False,
            "source": "fallback",
        }

    user_prompt = f"Öğrenci Seviyesi: {level_info}\n"
    if text:
        user_prompt += f"Öğrencinin Notu / Soru Metni: {text}\n"
    else:
        user_prompt += "Görseldeki soruyu oku ve adım adım çöz.\n"

    # 1. Öncelik: Gemini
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
        print(f"[solve] Gemini hatası, yedeğe geçiliyor: {e}")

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
            print(f"[solve] Ollama hatası: {e}")

    # 3. Fallback: Sadece fotoğraf varsa ve Gemini kapalıysa
    return {
        "recognizedText": "",
        "subject": None,
        "answer": "",
        "explanation": "Şu an fotoğraf okuyamıyorum, soruyu metin olarak yazar mısın?",
        "confident": False,
        "source": "fallback",
    }
