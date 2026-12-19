# Yapay zeka asistanları için giriş noktası

Bu depo 3 kişilik bir hackathon projesidir: eğitimde fırsat eşitliği için öğrencileri gönüllü eğitmenlerle buluşturan platform.

| Klasör | Sahibi | Önce oku |
|---|---|---|
| `frontend/` | Frontend (Vite + React + TS) | [`docs/frontend-guide.md`](docs/frontend-guide.md) |
| `backend/` | Backend (ASP.NET Core 9 + SQL Server) | [`backend/README.md`](backend/README.md) |
| `ai/` | Yapay zeka servisi (Ollama) | [`docs/ai-contract.md`](docs/ai-contract.md); backend ile birlikte deneme: [`docs/ai-integration-test.md`](docs/ai-integration-test.md) |
| `shared/` | Ortak veri: `curriculum.json` (MEB konu listesi) | Kodları değiştirme, yalnızca ekle |

Kurallar:
- Yalnızca kendi klasörünüzde değişiklik yapın; başka ekibin klasörüne dokunmayın.
- Backend'de olmayan endpoint/alan uydurmayın; belgede yoksa sorun veya mock ile işaretleyin.
- Belge ile Swagger (`http://localhost:5031/swagger`) çelişirse Swagger doğrudur.
