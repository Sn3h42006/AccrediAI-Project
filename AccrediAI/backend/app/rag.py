import os
import re
import uuid
from pathlib import Path
from typing import List, Dict, Any

import chromadb
from chromadb.utils import embedding_functions
import fitz
from docx import Document as DocxDocument

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = Path(os.getenv("UPLOAD_PATH", str(DATA_DIR / "uploads"))).resolve()
CHROMA_DIR = Path(os.getenv("CHROMA_PATH", str(DATA_DIR / "chroma"))).resolve()
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
CHROMA_DIR.mkdir(parents=True, exist_ok=True)

# Chroma's SentenceTransformer function downloads a small, general-purpose model on first use.
embedding_fn = embedding_functions.SentenceTransformerEmbeddingFunction(
    model_name="all-MiniLM-L6-v2"
)
client = chromadb.PersistentClient(path=str(CHROMA_DIR))
collection = client.get_or_create_collection(
    name="institutional_knowledge",
    embedding_function=embedding_fn,
    metadata={"hnsw:space": "cosine"},
)

def extract_text(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        with fitz.open(path) as pdf:
            return "\n".join(page.get_text("text") for page in pdf)
    if suffix == ".docx":
        doc = DocxDocument(path)
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text.strip() for cell in row.cells))
        return "\n".join(parts)
    if suffix == ".txt":
        return path.read_text(encoding="utf-8", errors="ignore")
    raise ValueError("Unsupported file type. Upload PDF, DOCX, or TXT.")

def chunk_text(text: str, size: int = 900, overlap: int = 140) -> List[str]:
    clean = re.sub(r"\s+", " ", text).strip()
    if not clean:
        return []
    chunks, start = [], 0
    while start < len(clean):
        end = min(start + size, len(clean))
        chunk = clean[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end == len(clean):
            break
        start = max(end - overlap, start + 1)
    return chunks

def ingest_file(filename: str, content: bytes) -> Dict[str, Any]:
    safe_name = Path(filename).name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in {".pdf", ".docx", ".txt"}:
        raise ValueError("Only PDF, DOCX, and TXT files are supported.")
    stored_name = f"{uuid.uuid4().hex}_{safe_name}"
    path = UPLOAD_DIR / stored_name
    path.write_bytes(content)
    text = extract_text(path)
    chunks = chunk_text(text)
    if not chunks:
        path.unlink(missing_ok=True)
        raise ValueError("No readable text was found. For scanned PDFs, run OCR and upload a searchable PDF.")
    doc_id = uuid.uuid4().hex
    ids = [f"{doc_id}_{i}" for i in range(len(chunks))]
    metadatas = [{"document_id": doc_id, "filename": safe_name, "chunk": i} for i in range(len(chunks))]
    collection.add(ids=ids, documents=chunks, metadatas=metadatas)
    return {"document_id": doc_id, "filename": safe_name, "chunks": len(chunks), "characters": len(text)}

def retrieve(query: str, k: int = 5) -> List[Dict[str, Any]]:
    if collection.count() == 0:
        return []
    result = collection.query(query_texts=[query], n_results=min(k, collection.count()))
    docs = result.get("documents", [[]])[0]
    metas = result.get("metadatas", [[]])[0]
    distances = result.get("distances", [[]])[0]
    items = []
    for doc, meta, distance in zip(docs, metas, distances):
        items.append({
            "text": doc,
            "filename": meta.get("filename", "Unknown document"),
            "chunk": meta.get("chunk", 0),
            "distance": round(float(distance), 4),
        })
    return items

def list_documents() -> List[Dict[str, Any]]:
    if collection.count() == 0:
        return []
    all_items = collection.get(include=["metadatas"])
    unique = {}
    for meta in all_items.get("metadatas", []):
        unique[meta["document_id"]] = meta["filename"]
    return [{"document_id": key, "filename": value} for key, value in unique.items()]

def delete_document(document_id: str) -> bool:
    existing = collection.get(where={"document_id": document_id}, include=["metadatas"])
    ids = existing.get("ids", [])
    if not ids:
        return False
    collection.delete(ids=ids)
    return True
