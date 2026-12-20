"""Yapay zeka servisi (FastAPI)."""

from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI
from ollama import chat

load_dotenv()

from app.analyze import LLM_MODEL, analyze
from app.mentor import MentorEngine
from app.rank import rank
from app.schemas import (
    AnalyzeRequest, AnalyzeResponse,
    MentorChatRequest, MentorChatResponse,
    RankRequest, RankResponse,
    SolveRequest, SolveResponse,
)
from app.solve import solve_question
from app.topic_index import TopicIndex

SERVICE_VERSION = "2026-12-20 gemini-solve-v1"
state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    state["index"] = TopicIndex()
    state["index"].search("ısınma")
    state["mentor"] = MentorEngine()
    try:
        chat(model=LLM_MODEL, messages=[{"role": "user", "content": "merhaba"}],
             think=False, keep_alive=-1, options={"num_predict": 1})
    except Exception as e:
        print(f"Uyarı: Ollama başlangıç ısınması atlandı ({e})")
    print(f"Hazır ({SERVICE_VERSION}): {len(state['index'].topics)} konu, yerel yedek {LLM_MODEL}")
    yield


app = FastAPI(title="EsitEgitim AI Service", version="0.2.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "version": SERVICE_VERSION, "topics": len(state["index"].topics), "llm": LLM_MODEL}


@app.post("/analyze", response_model=AnalyzeResponse)
def analyze_endpoint(req: AnalyzeRequest) -> AnalyzeResponse:
    return analyze(state["index"], req)


@app.post("/rank", response_model=RankResponse)
def rank_endpoint(req: RankRequest) -> RankResponse:
    return rank(state["index"], req)


@app.post("/mentor/chat", response_model=MentorChatResponse)
def mentor_chat_endpoint(req: MentorChatRequest) -> MentorChatResponse:
    return state["mentor"].chat(req)


@app.post("/solve", response_model=SolveResponse)
async def solve_endpoint(req: SolveRequest) -> SolveResponse:
    result = await solve_question(req.model_dump())
    return SolveResponse(**result)
