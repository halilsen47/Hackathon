import os
import json
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

def get_client():
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    return genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=15000))

def generate_mentor_reply(system_prompt: str, contents: list[dict], use_search: bool = False) -> str:
    client = get_client()
    if client is None:
        raise RuntimeError("GEMINI_API_KEY tanımlı değil")

    formatted = []
    for msg in contents:
        role = "model" if msg["role"] == "assistant" else "user"
        formatted.append(types.Content(role=role, parts=[types.Part.from_text(text=msg["content"])]))

    tools = [{"google_search": {}}] if use_search else None
    config = types.GenerateContentConfig(
        system_instruction=system_prompt,
        temperature=0.4,
        max_output_tokens=2048,
        tools=tools,
    )
    resp = client.models.generate_content(
        model=MODEL_NAME,
        contents=formatted,
        config=config,
    )
    if not resp.text:
        raise RuntimeError("Gemini boş yanıt döndü")
    return resp.text.strip()

def generate_solve_json(system_prompt: str, text_prompt: str, image_bytes: bytes | None = None, mime_type: str | None = None) -> dict:
    client = get_client()
    if client is None:
        raise RuntimeError("GEMINI_API_KEY tanımlı değil")

    parts = []
    if image_bytes and mime_type:
        parts.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type))
    parts.append(types.Part.from_text(text=text_prompt))

    config = types.GenerateContentConfig(
        system_instruction=system_prompt,
        temperature=0.2,
        max_output_tokens=2048,
        response_mime_type="application/json",
    )
    resp = client.models.generate_content(
        model=MODEL_NAME,
        contents=[types.Content(role="user", parts=parts)],
        config=config,
    )
    if not resp.text:
        raise RuntimeError("Gemini boş JSON yanıtı döndü")
    return json.loads(resp.text)
