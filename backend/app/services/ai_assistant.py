from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional
import json

import httpx
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import OLLAMA_BASE_URL, OLLAMA_MODEL

SECURITY_KNOWLEDGE_BASE = [
    {
        "title": "Parameterized SQL Queries (CWE-89)",
        "content": "Always use parameterized queries or ORM bindings instead of f-strings or string concatenation in SQL execute() calls.",
    },
    {
        "title": "Secret Management (CWE-798)",
        "content": "Never hardcode API keys, JWT secrets, or database passwords in source files. Load secrets from environment variables or a vault.",
    },
    {
        "title": "Safe Command Execution (CWE-78)",
        "content": "Avoid os.system() and subprocess with shell=True. Pass an argument list to subprocess.run(..., shell=False).",
    },
    {
        "title": "CycloneDX SBOM Compliance",
        "content": "Generate CycloneDX 1.5 SBOMs to track package purl identifiers, licenses, and vulnerable transitive dependencies.",
    },
]


def retrieve_project_context(
    query: str,
    project_root: Optional[Path],
    findings: List[Dict[str, Any]],
    top_k: int = 4,
) -> List[Dict[str, str]]:
    """Lightweight TF-IDF RAG over the active project's source files and security knowledge base."""
    docs: List[Dict[str, str]] = []

    for kb in SECURITY_KNOWLEDGE_BASE:
        docs.append({"source": f"KB: {kb['title']}", "text": kb["content"]})

    if findings:
        finding_summary = "\n".join(
            f"- [{f.get('severity')}] {f.get('title')} in {f.get('file_path')}:{f.get('line_number')} -> {f.get('remediation')}"
            for f in findings[:12]
        )
        docs.append({"source": "Active Scan Findings", "text": finding_summary})

    if project_root and project_root.exists():
        for path in sorted(project_root.rglob("*")):
            if not path.is_file():
                continue
            if any(p in {"node_modules", ".venv", "__pycache__", ".git"} for p in path.parts):
                continue
            if path.suffix.lower() not in {".py", ".js", ".ts", ".tsx", ".json", ".txt", ".md", ".yml", ".env"}:
                continue
            try:
                text = path.read_text(encoding="utf-8", errors="replace")[:3500]
                rel = path.relative_to(project_root).as_posix()
                docs.append({"source": f"File: {rel}", "text": text})
            except OSError:
                continue

    if not docs:
        return []

    corpus = [d["text"] for d in docs] + [query]
    try:
        vec = TfidfVectorizer(stop_words="english", max_features=1200)
        matrix = vec.fit_transform(corpus)
        sims = cosine_similarity(matrix[-1:], matrix[:-1]).flatten()
        ranked_indices = sims.argsort()[::-1][:top_k]
        return [docs[i] for i in ranked_indices if sims[i] > 0.01] or docs[:2]
    except Exception:
        return docs[:3]


async def check_ollama_available() -> Optional[str]:
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            if resp.status_code == 200:
                models = [m.get("name", "") for m in resp.json().get("models", [])]
                if models:
                    return OLLAMA_MODEL if OLLAMA_MODEL in models else models[0]
    except Exception:
        return None
    return None


def _build_local_intelligent_reply(
    prompt: str,
    project_name: Optional[str],
    context_chunks: List[Dict[str, str]],
    findings: List[Dict[str, Any]],
) -> str:
    q = prompt.lower()
    proj_label = project_name or "your workspace"

    if any(k in q for k in ("vulnerab", "security", "audit", "risk", "finding", "fix", "scan")):
        if findings:
            top = findings[:5]
            lines = [f"### Security Assessment for **{proj_label}**", ""]
            lines.append(f"I reviewed **{len(findings)}** active finding(s) from the latest backend scan:")
            for f in top:
                lines.append(
                    f"- **{f['severity']}** `{f['title']}` (`{f['file_path']}:{f['line_number']}`) — {f['remediation']}"
                )
            lines.extend([
                "",
                "#### Recommended Patch Pattern",
                "```python",
                "# Replace dynamic SQL or shell execution with parameterized/safe calls",
                "cursor.execute('SELECT id, email FROM users WHERE id = ?', (user_id,))",
                "```",
            ])
            return "\n".join(lines)
        return (
            f"No active vulnerabilities are currently logged for **{proj_label}**. "
            "Run **Code Analysis** or **Dependency Scanner** to refresh findings before remediation."
        )

    if any(k in q for k in ("doc", "explain", "structure", "architecture", "summary", "readme")):
        files_ctx = [c for c in context_chunks if c["source"].startswith("File:")]
        lines = [f"### Project Overview & Documentation: **{proj_label}**", ""]
        if files_ctx:
            lines.append("Key modules indexed via CodeShield RAG:")
            for c in files_ctx:
                preview = " ".join(c["text"].splitlines()[:4])[:180]
                lines.append(f"- **{c['source']}**: `{preview}...`")
        else:
            lines.append("Upload or select a project to generate module-level documentation from its source tree.")
        return "\n".join(lines)

    if any(k in q for k in ("fastapi", "python", "jwt", "auth", "endpoint", "code", "generate")):
        return (
            f"### Secure Implementation Suggestion ({proj_label})\n\n"
            "Here is a hardened FastAPI pattern following CodeShield security defaults:\n"
            "```python\n"
            "from fastapi import APIRouter, Depends, HTTPException\n"
            "from pydantic import BaseModel, Field\n\n"
            "router = APIRouter(prefix='/api/v1')\n\n"
            "class ItemRequest(BaseModel):\n"
            "    name: str = Field(min_length=2, max_length=64)\n\n"
            "@router.post('/items')\n"
            "async def create_item(payload: ItemRequest):\n"
            "    return {'status': 'created', 'name': payload.name}\n"
            "```\n"
            "Always validate request bodies with Pydantic constraints and avoid exposing internal stack traces."
        )

    # General contextual response grounded in retrieved chunks
    ctx_list = "\n".join(f"- **{c['source']}**" for c in context_chunks[:3]) or "- General CodeShield Knowledge Base"
    return (
        f"### CodeShield Assistant ({proj_label})\n\n"
        f"I analyzed your request against the most relevant project context:\n{ctx_list}\n\n"
        "Ask me to:\n"
        "1. **Explain or remediate** a specific SAST/dependency finding.\n"
        "2. **Generate secure code** (FastAPI endpoints, React hooks, parameterized queries).\n"
        "3. **Summarize architecture** or draft documentation for your selected project."
    )


async def stream_ai_response(
    prompt: str,
    project_name: Optional[str],
    project_root: Optional[Path],
    findings: List[Dict[str, Any]],
) -> AsyncGenerator[str, None]:
    context_chunks = retrieve_project_context(prompt, project_root, findings)
    ollama_model = await check_ollama_available()

    if ollama_model:
        context_text = "\n\n".join(f"[{c['source']}]\n{c['text']}" for c in context_chunks)
        system_msg = (
            "You are CodeShield AI, an expert software engineer and application security assistant. "
            "Give concise, actionable, secure code advice grounded in the provided project context."
        )
        user_msg = f"Project: {project_name or 'Workspace'}\n\nContext:\n{context_text}\n\nUser Question:\n{prompt}"

        yield f"data: {json.dumps({'type': 'meta', 'engine': f'Ollama ({ollama_model})', 'sources': [c['source'] for c in context_chunks]})}\n\n"
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                async with client.stream(
                    "POST",
                    f"{OLLAMA_BASE_URL}/api/chat",
                    json={
                        "model": ollama_model,
                        "stream": True,
                        "messages": [
                            {"role": "system", "content": system_msg},
                            {"role": "user", "content": user_msg},
                        ],
                    },
                ) as resp:
                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        chunk = json.loads(line)
                        token = chunk.get("message", {}).get("content", "")
                        if token:
                            yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
                        if chunk.get("done"):
                            break
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            return
        except Exception:
            pass

    # Deterministic, context-grounded local RAG fallback when Ollama isn't running
    engine_label = "CodeShield RAG Engine (Ollama offline)"
    yield f"data: {json.dumps({'type': 'meta', 'engine': engine_label, 'sources': [c['source'] for c in context_chunks]})}\n\n"
    full_reply = _build_local_intelligent_reply(prompt, project_name, context_chunks, findings)

    # Stream word-by-word cleanly
    words = full_reply.split(" ")
    for idx, word in enumerate(words):
        piece = word if idx == len(words) - 1 else word + " "
        yield f"data: {json.dumps({'type': 'token', 'content': piece})}\n\n"
    yield f"data: {json.dumps({'type': 'done'})}\n\n"
