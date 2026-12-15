# AccrediAI — NAAC Accreditation Intelligence Assistant

A runnable full-stack MVP for evidence-grounded NAAC accreditation support.

## Features
- Upload institutional PDF, DOCX, and TXT documents.
- RAG ingestion with chunking, metadata, embeddings, and ChromaDB retrieval.
- Ask questions with source-document citations.
- Generate editable SSR draft sections for NAAC Criteria 1–7.
- Map uploaded evidence to criteria and identify likely documentation gaps.
- Demo mode works without an LLM API key (answers are clearly labelled as context-based drafts).

> Important: This is an assistant, not an official NAAC compliance checker. Verify every generated statement, metric, and interpretation against the latest official NAAC framework and institutional records. Never submit generated content without IQAC/faculty review.

## Stack
- Frontend: React + Vite
- Backend: FastAPI
- RAG: ChromaDB + Sentence Transformers (`all-MiniLM-L6-v2`)
- Document parsing: PyMuPDF, python-docx
- Optional generation: OpenAI API

## Requirements
- Python 3.10+
- Node.js 18+
- Internet access on first backend startup to download the embedding model (unless already cached).

## 1. Start the backend

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # Windows
# cp .env.example .env   # macOS/Linux

uvicorn app.main:app --reload --port 8000
```

The API runs at http://localhost:8000 and interactive docs at http://localhost:8000/docs.

Optional: add an OpenAI API key to `backend/.env`:
```
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-4o-mini
```
Without a key, the app returns a clearly labelled evidence-based draft using retrieved excerpts.

## 2. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally http://localhost:5173).

## Demo workflow
1. Open **Knowledge Base** and upload institutional reports, policies, annual reports, and NAAC manuals.
2. Ask a question such as: "Summarize the institution's research and innovation initiatives."
3. Select a criterion and generate a draft SSR section.
4. Run the evidence gap scan and review the suggested missing evidence.

## API endpoints
- `GET /api/health`
- `GET /api/criteria`
- `GET /api/documents`
- `POST /api/documents/upload` (multipart file)
- `POST /api/chat`
- `POST /api/ssr/generate`
- `GET /api/evidence/gap-analysis`

## Data and privacy
Uploaded files and the vector index are stored locally under `backend/data/`. Do not upload confidential student/staff records to an environment that is not approved by your institution. Add authentication, role-based access, encryption, backups, and audit logging before institutional deployment.
