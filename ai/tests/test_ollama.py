import time
from ollama import chat, embed
from pydantic import BaseModel

class Analiz(BaseModel):
    ders: str
    sinif: int
    zorluk: int

t = time.time()
r = chat(
    model="qwen3:8b",
    messages=[{"role": "user", "content": "Soru: 3/4 + 2/5 kaçtır? Bu sorunun dersini, sınıf düzeyini ve 1-5 arası zorluğunu ver."}],
    format=Analiz.model_json_schema(),
    think=False,
    keep_alive=-1,
    options={"temperature": 0, "num_ctx": 4096},
)
print("LLM:", Analiz.model_validate_json(r.message.content), f"{time.time()-t:.2f} sn")

t = time.time()
e = embed(model="bge-m3", input=["rasyonel sayılarda toplama"],
          keep_alive=-1, options={"num_gpu": 0})
print("Embedding boyutu:", len(e.embeddings[0]), f"{time.time()-t:.2f} sn")