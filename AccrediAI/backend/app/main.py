import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

from .criteria import CRITERIA, GAP_CHECKLIST
from .rag import ingest_file, retrieve, list_documents, delete_document

app = FastAPI(
    title="AccrediAI API",
    description="Evidence-grounded NAAC accreditation assistance using RAG.",
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    question: str = Field(min_length=3, max_length=4000)
    criterion: Optional[int] = Field(default=None, ge=1, le=7)

class SSRRequest(BaseModel):
    criterion: int = Field(ge=1, le=7)
    institution_name: str = "Your Institution"
    focus: str = Field(default="", max_length=2000)

def llm_generate(prompt: str) -> Optional[str]:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        from openai import OpenAI
        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            temperature=0.2,
            messages=[
                {"role": "system", "content": (
                    "You are AccrediAI, an institutional accreditation documentation assistant. "
                    "Use only the supplied evidence. Never invent institutional facts, numbers, "
                    "dates, names, approvals, or compliance status. Mark missing facts as [DATA REQUIRED]. "
                    "Distinguish evidence from recommendations and cite source filenames inline."
                )},
                {"role": "user", "content": prompt},
            ],
        )
        return response.choices[0].message.content
    except Exception as exc:
        return f"LLM generation unavailable ({type(exc).__name__}). Showing evidence-based fallback instead."

def make_context(items):
    return "\n\n".join(
        f"[Source: {x['filename']} | chunk {x['chunk']}]\n{x['text']}"
        for x in items
    )

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "AccrediAI", "version": "1.0.0"}

@app.get("/api/criteria")
def criteria():
    return CRITERIA

@app.get("/api/documents")
def documents():
    return list_documents()

@app.post("/api/documents/upload")
async def upload_document(file: UploadFile = File(...)):
    try:
        content = await file.read()
        if len(content) > 20 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="File exceeds 20 MB limit.")
        return ingest_file(file.filename or "uploaded-file.txt", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not process file: {exc}")

@app.delete("/api/documents/{document_id}")
def remove_document(document_id: str):
    if not delete_document(document_id):
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"deleted": True, "document_id": document_id}

@app.post("/api/chat")
def chat(request: ChatRequest):
    query = request.question
    if request.criterion:
        query = f"NAAC Criterion {request.criterion}: {query}"
    sources = retrieve(query, k=6)
    if not sources:
        return {
            "answer": "Your institutional knowledge base is empty. Upload relevant NAAC guidelines, SSRs, annual reports, policies, and evidence documents first.",
            "sources": [],
            "mode": "no-context",
        }
    context = make_context(sources)
    prompt = (
        f"User question: {request.question}\n"
        f"Criterion filter: {request.criterion or 'Not specified'}\n\n"
        f"Retrieved institutional evidence:\n{context}\n\n"
        "Answer accurately and concisely. Separate documented facts from suggested next steps. "
        "If evidence is insufficient, state exactly what is missing. Cite filenames."
    )
    generated = llm_generate(prompt)
    if generated and not generated.startswith("LLM generation unavailable"):
        answer, mode = generated, "llm-rag"
    else:
        excerpts = "\n\n".join(
            f"**{s['filename']}** (chunk {s['chunk']}): {s['text'][:650]}{'…' if len(s['text']) > 650 else ''}"
            for s in sources[:4]
        )
        answer = (
            "### Evidence retrieved\n"
            "No LLM API key is configured, so this is a retrieval preview rather than a generated conclusion. "
            "Review the excerpts below and avoid treating them as verified compliance claims.\n\n"
            + excerpts
            + "\n\n**Suggested next step:** Configure an LLM provider and ask a focused question about the evidence."
        )
        mode = "retrieval-preview"
    return {"answer": answer, "sources": sources, "mode": mode}

@app.post("/api/ssr/generate")
def generate_ssr(request: SSRRequest):
    criterion = next(c for c in CRITERIA if c["id"] == request.criterion)
    query = f"NAAC Criterion {request.criterion} {criterion['name']} {criterion['focus']} {request.focus}"
    sources = retrieve(query, k=10)
    context = make_context(sources)
    prompt = (
        f"Prepare an editable SSR draft section for {request.institution_name}.\n"
        f"NAAC Criterion {request.criterion}: {criterion['name']}.\n"
        f"Criterion focus: {criterion['focus']}.\n"
        f"Faculty-provided focus: {request.focus or 'No additional focus supplied'}.\n\n"
        f"Available evidence:\n{context or '[NO INSTITUTIONAL EVIDENCE RETRIEVED]'}\n\n"
        "Create a structured draft with: (1) narrative, (2) evidence-backed points, "
        "(3) data fields that must be completed, (4) suggested supporting documents, "
        "(5) verification checklist. Never fabricate data. Insert [DATA REQUIRED] wherever facts are absent. "
        "Cite filenames for factual claims."
    )
    generated = llm_generate(prompt)
    if generated and not generated.startswith("LLM generation unavailable"):
        draft, mode = generated, "llm-rag"
    else:
        evidence = "\n".join(
            f"- {s['filename']}: {s['text'][:420]}{'…' if len(s['text']) > 420 else ''}"
            for s in sources[:6]
        ) or "- [DATA REQUIRED] Upload criterion-relevant institutional evidence."
        draft = f"""# SSR Draft — Criterion {request.criterion}: {criterion['name']}

## 1. Institutional narrative
[DATA REQUIRED] Describe the institution's approach to {criterion['name'].lower()}, including the relevant academic years, policies, processes, outcomes, and measurable impact.

## 2. Evidence retrieved
{evidence}

## 3. Data requiring faculty/IQAC input
- [DATA REQUIRED] Academic-year-wise quantitative data and metric values.
- [DATA REQUIRED] Approvals, dates, responsible committees, and outcomes.
- [DATA REQUIRED] Verified examples and measurable impact.
- [DATA REQUIRED] Metric-specific supporting evidence and web links, where applicable.

## 4. Suggested supporting documents
{chr(10).join('- ' + x for x in GAP_CHECKLIST[request.criterion])}

## 5. Verification checklist
- Confirm every figure against the institution's primary records.
- Confirm the applicable NAAC manual, metric definition, and assessment period.
- Attach evidence and ensure each claim is traceable to its source.
- Obtain IQAC/faculty approval before use.

> Draft mode: retrieval preview. This is not a final SSR response and does not establish compliance."""
        mode = "template-with-retrieval"
    return {"draft": draft, "sources": sources, "mode": mode, "criterion": criterion}

@app.get("/api/evidence/gap-analysis")
def gap_analysis():
    docs = list_documents()
    all_text = " ".join(
        item["text"].lower()
        for item in retrieve("institutional NAAC accreditation evidence research teaching learning infrastructure governance students", k=30)
    )
    results = []
    for criterion in CRITERIA:
        checks = GAP_CHECKLIST[criterion["id"]]
        mapped = []
        missing = []
        for check in checks:
            tokens = [t for t in check.lower().replace("/", " ").split() if len(t) > 4]
            # Heuristic only: indicates keyword presence in retrieved text, not NAAC compliance.
            hits = [t for t in tokens if t in all_text]
            if len(hits) >= max(1, min(2, len(tokens))):
                mapped.append({"item": check, "status": "possible-match", "matched_terms": hits})
            else:
                missing.append({"item": check, "status": "not-found-in-retrieved-evidence"})
        results.append({
            "criterion": criterion,
            "mapped": mapped,
            "potential_gaps": missing,
            "note": "Keyword-based preliminary scan only; faculty must verify manually."
        })
    return {"documents_count": len(docs), "results": results}
