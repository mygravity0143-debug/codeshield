# CodeShield — AI-Powered Development & Cybersecurity Platform

**BUILD SMARTER. CODE BETTER. STAY SECURE.**

CodeShield unifies AI-assisted software development and application security into a single FastAPI + React/TypeScript workspace.

## Implemented Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Tailwind CSS (Dark Midnight Navy + Light Slate themes), Framer Motion + CSS keyframes, Lucide icons.
- **Backend (`backend/`)**: Python 3.12, FastAPI, SQLite + SQLAlchemy, PyJWT auth, Python `ast` + regex SAST engine, Smart Debugger & diff patcher, OSV API + local advisory dependency scanner, CycloneDX 1.5 SBOM generator, Website Security Scanner, and TF-IDF RAG + Ollama SSE AI Assistant.

## Running Locally

### 1. Backend (FastAPI)
```powershell
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (Vite + React)
```powershell
cd frontend
pnpm install
pnpm run dev
```
Open `http://localhost:5173` and sign in with the pre-seeded demo account (`alex@codeshield.dev` / `CodeShield!2026`) or register a new account.

### 3. Tests
```powershell
cd backend
python -m pytest -v
```
