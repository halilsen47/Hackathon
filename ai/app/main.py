"""Yapay zeka servisi (FastAPI).

Çalıştırma (ai klasöründe, .venv aktifken):
    uvicorn app.main:app --port 8000

Dokümantasyon: http://localhost:8000/docs  (tarayıcıda kendiniz açın)
Sözleşme: ../docs/ai-contract.md
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from ollama import chat

from app.analyze import LLM_MODEL, analyze
from app.mentor import MentorEngine
from app.rank import rank
from app.schemas import (AnalyzeRequest, AnalyzeResponse, MentorChatRequest, MentorChatResponse,
                         RankRequest, RankResponse)
from app.topic_index import TopicIndex

state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    state["index"] = TopicIndex()  # embedding'leri yükle (gerekirse üret)
    state["index"].search("ısınma")  # bge-m3'ü belleğe al
    state["mentor"] = MentorEngine()  # bölüm kartı embedding'leri
    chat(model=LLM_MODEL, messages=[{"role": "user", "content": "merhaba"}],
         think=False, keep_alive=-1, options={"num_predict": 1})  # qwen3'ü belleğe al
    print(f"Hazır: {len(state['index'].topics)} konu, model {LLM_MODEL}")
    yield


app = FastAPI(title="EsitEgitim AI Service", version="0.1.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "topics": len(state["index"].topics), "llm": LLM_MODEL}


@app.post("/analyze", response_model=AnalyzeResponse)
def analyze_endpoint(req: AnalyzeRequest) -> AnalyzeResponse:
    return analyze(state["index"], req)


@app.post("/rank", response_model=RankResponse)
def rank_endpoint(req: RankRequest) -> RankResponse:
    return rank(state["index"], req)


@app.post("/mentor/chat", response_model=MentorChatResponse)
def mentor_chat_endpoint(req: MentorChatRequest) -> MentorChatResponse:
    """TASLAK: docs/ai-contract.md'ye henüz eklenmedi (backend onayı bekleniyor)."""
    return state["mentor"].chat(req)
