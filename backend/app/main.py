from contextlib import asynccontextmanager
import io
import json
from pathlib import Path
import shutil
import zipfile
from typing import Any, Dict, List, Optional

import re
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, JSONResponse, StreamingResponse
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.config import PROJECTS_DIR
from app.database import (
    ChatHistory,
    Finding,
    Project,
    SbomRecord,
    ScanRecord,
    SessionLocal,
    User,
    init_db,
    get_db,
)
from app.services.ai_assistant import check_ollama_available, stream_ai_response
from app.services.code_analyzer import analyze_project_directory
from app.services.debugger import debug_code
from app.services.dependency_scanner import extract_dependencies, scan_project_dependencies
from app.services.sbom_generator import generate_cyclonedx_sbom
from app.services.seed import seed_initial_data
from app.services.url_scanner import scan_website_url


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        await seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="CodeShield API",
    description="AI-Powered Software Development & Cybersecurity Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(default="Software Security Engineer", max_length=80)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        val = v.strip().lower()
        if not EMAIL_REGEX.match(val):
            raise ValueError("Invalid email address format")
        return val


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        val = v.strip().lower()
        if not EMAIL_REGEX.match(val):
            raise ValueError("Invalid email address format")
        return val


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    language: str = Field(default="Python", max_length=64)
    initial_file_name: Optional[str] = None
    initial_file_content: Optional[str] = None


class FileUpdateRequest(BaseModel):
    file_path: str
    content: str


class DebugRequest(BaseModel):
    code: str = Field(min_length=1)
    language: str = Field(default="python")
    error_message: str = Field(default="")
    project_id: Optional[int] = None
    file_path: Optional[str] = None


class UrlScanRequest(BaseModel):
    url: str = Field(min_length=3, max_length=512)
    project_id: Optional[int] = None


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    project_id: Optional[int] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _get_owned_project(db: Session, project_id: int, user_id: int) -> Project:
    proj = db.query(Project).filter(Project.id == project_id, Project.owner_id == user_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    return proj


def _recompute_project_metrics(project: Project, db: Session) -> None:
    root = Path(project.storage_path)
    file_count = 0
    total_lines = 0
    if root.exists():
        for p in root.rglob("*"):
            if p.is_file() and not any(x in p.parts for x in (".git", "node_modules", "__pycache__", ".venv")):
                file_count += 1
                try:
                    total_lines += len(p.read_text(encoding="utf-8", errors="replace").splitlines())
                except OSError:
                    pass
    project.file_count = file_count
    project.total_lines = total_lines

    latest_scans = (
        db.query(ScanRecord)
        .filter(ScanRecord.project_id == project.id, ScanRecord.status == "completed")
        .order_by(desc(ScanRecord.created_at))
        .limit(4)
        .all()
    )
    if latest_scans:
        project.security_score = round(sum(s.security_score for s in latest_scans) / len(latest_scans), 1)
    db.commit()


def _build_tree(root: Path, current: Path) -> List[Dict[str, Any]]:
    nodes = []
    if not current.exists():
        return nodes
    entries = sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
    for entry in entries:
        if entry.name in {".git", "node_modules", "__pycache__", ".venv"}:
            continue
        rel = entry.relative_to(root).as_posix()
        if entry.is_dir():
            nodes.append({
                "name": entry.name,
                "path": rel,
                "type": "directory",
                "children": _build_tree(root, entry),
            })
        else:
            nodes.append({
                "name": entry.name,
                "path": rel,
                "type": "file",
                "size": entry.stat().st_size,
            })
    return nodes


def _safe_resolve_file(root: Path, rel_path: str) -> Path:
    resolved = (root / rel_path).resolve()
    root_resolved = root.resolve()
    if root_resolved not in resolved.parents and resolved != root_resolved:
        raise HTTPException(status_code=400, detail="Invalid file path traversal detected")
    return resolved


# ---------------------------------------------------------------------------
# Health & Auth
# ---------------------------------------------------------------------------
@app.get("/api/health")
async def health_check():
    ollama_model = await check_ollama_available()
    return {
        "status": "healthy",
        "service": "CodeShield API",
        "ollama_connected": bool(ollama_model),
        "ollama_model": ollama_model,
    }


@app.post("/api/auth/register")
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        role=payload.role.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
        },
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_access_token(user.id, user.email)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
        },
    }


@app.get("/api/auth/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
    }


# ---------------------------------------------------------------------------
# Project Management
# ---------------------------------------------------------------------------
@app.get("/api/projects")
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = (
        db.query(Project)
        .filter(Project.owner_id == user.id)
        .order_by(desc(Project.updated_at))
        .all()
    )
    result = []
    for p in projects:
        open_findings = db.query(Finding).filter(Finding.project_id == p.id, Finding.fixed == False).count()  # noqa: E712
        last_scan = (
            db.query(ScanRecord)
            .filter(ScanRecord.project_id == p.id)
            .order_by(desc(ScanRecord.created_at))
            .first()
        )
        result.append({
            "id": p.id,
            "name": p.name,
            "description": p.description,
            "language": p.language,
            "security_score": p.security_score,
            "file_count": p.file_count,
            "total_lines": p.total_lines,
            "open_findings": open_findings,
            "last_scan_at": last_scan.created_at.isoformat() if last_scan else None,
            "created_at": p.created_at.isoformat(),
        })
    return {"projects": result}


@app.post("/api/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = Project(
        owner_id=user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        language=payload.language.strip(),
        storage_path="",
    )
    db.add(proj)
    db.commit()
    db.refresh(proj)

    proj_dir = PROJECTS_DIR / f"proj_{user.id}_{proj.id}"
    proj_dir.mkdir(parents=True, exist_ok=True)
    proj.storage_path = str(proj_dir)

    if payload.initial_file_name and payload.initial_file_content is not None:
        safe_name = Path(payload.initial_file_name).name
        target = proj_dir / safe_name
        target.write_text(payload.initial_file_content, encoding="utf-8")
    else:
        readme = proj_dir / "README.md"
        readme.write_text(f"# {proj.name}\n\n{proj.description}\n", encoding="utf-8")

    db.commit()
    _recompute_project_metrics(proj, db)
    db.refresh(proj)
    return {
        "id": proj.id,
        "name": proj.name,
        "description": proj.description,
        "language": proj.language,
        "security_score": proj.security_score,
        "file_count": proj.file_count,
        "total_lines": proj.total_lines,
    }


@app.post("/api/projects/{project_id}/upload")
async def upload_project_files(
    project_id: int,
    files: List[UploadFile] = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    root.mkdir(parents=True, exist_ok=True)

    saved_paths: List[str] = []
    for upload in files:
        filename = upload.filename or "uploaded_file.txt"
        raw = await upload.read()

        if filename.lower().endswith(".zip"):
            try:
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    for member in zf.infolist():
                        if member.is_dir():
                            continue
                        member_rel = Path(member.filename)
                        if member_rel.is_absolute() or ".." in member_rel.parts:
                            continue
                        dest = _safe_resolve_file(root, member_rel.as_posix())
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        dest.write_bytes(zf.read(member))
                        saved_paths.append(dest.relative_to(root).as_posix())
            except zipfile.BadZipFile:
                raise HTTPException(status_code=400, detail=f"Invalid ZIP archive: {filename}")
        else:
            rel_clean = filename.lstrip("/\\")
            dest = _safe_resolve_file(root, rel_clean)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
            saved_paths.append(dest.relative_to(root).as_posix())

    _recompute_project_metrics(proj, db)
    return {
        "project_id": proj.id,
        "uploaded_count": len(saved_paths),
        "saved_files": saved_paths,
        "file_count": proj.file_count,
        "total_lines": proj.total_lines,
    }


@app.get("/api/projects/{project_id}/tree")
def get_project_tree(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    return {
        "project_id": proj.id,
        "name": proj.name,
        "tree": _build_tree(root, root),
    }


@app.get("/api/projects/{project_id}/file")
def read_project_file(
    project_id: int,
    path: str = Query(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    target = _safe_resolve_file(root, path)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return {
        "file_path": path,
        "content": target.read_text(encoding="utf-8", errors="replace"),
    }


@app.put("/api/projects/{project_id}/file")
def update_project_file(
    project_id: int,
    payload: FileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    target = _safe_resolve_file(root, payload.file_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(payload.content, encoding="utf-8")
    _recompute_project_metrics(proj, db)
    return {
        "status": "saved",
        "file_path": payload.file_path,
        "file_count": proj.file_count,
        "total_lines": proj.total_lines,
    }


@app.delete("/api/projects/{project_id}")
def delete_project(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    if root.exists():
        shutil.rmtree(root, ignore_errors=True)
    db.delete(proj)
    db.commit()
    return {"status": "deleted", "project_id": project_id}


# ---------------------------------------------------------------------------
# Code Analysis (SAST)
# ---------------------------------------------------------------------------
@app.post("/api/projects/{project_id}/analyze")
def run_code_analysis(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    root = Path(proj.storage_path)
    res = analyze_project_directory(root)
    counts = res["severity_counts"]

    scan = ScanRecord(
        project_id=proj.id,
        scan_type="code",
        target=proj.name,
        status="completed",
        security_score=res["security_score"],
        critical_count=counts["Critical"],
        high_count=counts["High"],
        medium_count=counts["Medium"],
        low_count=counts["Low"],
        summary=f"Analyzed {res['files_scanned']} files ({res['total_lines']} lines)",
        details={"scanned_files": res["scanned_files"]},
    )
    db.add(scan)
    db.commit()
    db.refresh(scan)

    saved_findings = []
    for f in res["findings"]:
        row = Finding(scan_id=scan.id, project_id=proj.id, **f)
        db.add(row)
        db.flush()
        saved_findings.append({
            "id": row.id,
            **f,
            "fixed": False,
        })
    db.commit()

    _recompute_project_metrics(proj, db)
    return {
        "scan_id": scan.id,
        "project_id": proj.id,
        "files_scanned": res["files_scanned"],
        "total_lines": res["total_lines"],
        "security_score": res["security_score"],
        "severity_counts": counts,
        "scanned_files": res["scanned_files"],
        "findings": saved_findings,
    }


@app.get("/api/projects/{project_id}/findings")
def get_project_findings(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    latest_scan = (
        db.query(ScanRecord)
        .filter(ScanRecord.project_id == proj.id, ScanRecord.scan_type == "code")
        .order_by(desc(ScanRecord.created_at))
        .first()
    )
    if not latest_scan:
        return {"scan_id": None, "findings": [], "scanned_files": []}
    rows = db.query(Finding).filter(Finding.scan_id == latest_scan.id).all()
    return {
        "scan_id": latest_scan.id,
        "security_score": latest_scan.security_score,
        "scanned_files": (latest_scan.details or {}).get("scanned_files", []),
        "findings": [
            {
                "id": r.id,
                "category": r.category,
                "severity": r.severity,
                "title": r.title,
                "description": r.description,
                "file_path": r.file_path,
                "line_number": r.line_number,
                "code_snippet": r.code_snippet,
                "cwe_id": r.cwe_id,
                "remediation": r.remediation,
                "fixed": r.fixed,
            }
            for r in rows
        ],
    }


# ---------------------------------------------------------------------------
# Smart Debugging
# ---------------------------------------------------------------------------
@app.post("/api/debug/analyze")
def analyze_debug(
    payload: DebugRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = debug_code(payload.code, payload.language, payload.error_message)

    if payload.project_id:
        proj = _get_owned_project(db, payload.project_id, user.id)
        counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
        for issue in result["issues"]:
            sev = issue["severity"]
            if sev in counts:
                counts[sev] += 1
        score = max(25.0, round(100.0 - len(result["issues"]) * 12.0, 1))
        scan = ScanRecord(
            project_id=proj.id,
            scan_type="debug",
            target=payload.file_path or "Debug Snippet",
            status="completed",
            security_score=score,
            critical_count=counts["Critical"],
            high_count=counts["High"],
            medium_count=counts["Medium"],
            low_count=counts["Low"],
            summary=result["explanation"],
            details={"issues": result["issues"]},
        )
        db.add(scan)
        db.commit()

    return result


# ---------------------------------------------------------------------------
# Dependency Vulnerability Scanner
# ---------------------------------------------------------------------------
@app.post("/api/projects/{project_id}/dependencies")
async def run_dependency_scan(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    res = await scan_project_dependencies(Path(proj.storage_path), proj.name)
    counts = res["severity_counts"]

    scan = ScanRecord(
        project_id=proj.id,
        scan_type="dependency",
        target=proj.name,
        status="completed",
        security_score=res["security_score"],
        critical_count=counts["Critical"],
        high_count=counts["High"],
        medium_count=counts["Medium"],
        low_count=counts["Low"],
        summary=f"Scanned {len(res['packages'])} dependencies ({res['data_source']})",
        details={"packages": res["packages"], "graph": res["graph"], "data_source": res["data_source"]},
    )
    db.add(scan)
    db.commit()
    db.refresh(scan)

    for f in res["findings"]:
        db.add(Finding(scan_id=scan.id, project_id=proj.id, **f))
    db.commit()

    _recompute_project_metrics(proj, db)
    return {
        "scan_id": scan.id,
        **res,
    }


@app.get("/api/projects/{project_id}/dependencies/latest")
def get_latest_dependency_scan(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    latest = (
        db.query(ScanRecord)
        .filter(ScanRecord.project_id == proj.id, ScanRecord.scan_type == "dependency")
        .order_by(desc(ScanRecord.created_at))
        .first()
    )
    if not latest:
        return {"scan_id": None, "packages": [], "graph": {"nodes": [], "edges": []}, "severity_counts": {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}}
    details = latest.details or {}
    return {
        "scan_id": latest.id,
        "security_score": latest.security_score,
        "packages": details.get("packages", []),
        "graph": details.get("graph", {"nodes": [], "edges": []}),
        "data_source": details.get("data_source", "Saved scan"),
        "severity_counts": {
            "Critical": latest.critical_count,
            "High": latest.high_count,
            "Medium": latest.medium_count,
            "Low": latest.low_count,
        },
    }


# ---------------------------------------------------------------------------
# Website Security Scanner
# ---------------------------------------------------------------------------
@app.post("/api/url-scan")
async def run_url_scan(
    payload: UrlScanRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.project_id:
        _get_owned_project(db, payload.project_id, user.id)

    res = await scan_website_url(payload.url)
    counts = res["severity_counts"]
    scan = ScanRecord(
        project_id=payload.project_id,
        scan_type="url",
        target=res["url"],
        status=res["status"],
        security_score=res["security_score"],
        critical_count=counts["Critical"],
        high_count=counts["High"],
        medium_count=counts["Medium"],
        low_count=counts["Low"],
        summary=res["error"] if not res["reachable"] else f"HTTP {res['http_status']} — Score {res['security_score']}",
        details=res,
    )
    db.add(scan)
    db.commit()
    db.refresh(scan)

    for f in res["findings"]:
        db.add(Finding(scan_id=scan.id, project_id=payload.project_id, **f))
    db.commit()

    return {"scan_id": scan.id, **res}


# ---------------------------------------------------------------------------
# SBOM Generator (CycloneDX)
# ---------------------------------------------------------------------------
@app.post("/api/projects/{project_id}/sbom")
async def create_sbom(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    dep_res = await scan_project_dependencies(Path(proj.storage_path), proj.name)
    doc = generate_cyclonedx_sbom(proj.name, "1.0.0", dep_res["packages"])

    record = SbomRecord(
        project_id=proj.id,
        format_name="CycloneDX",
        spec_version="1.5",
        component_count=len(doc["components"]),
        document=doc,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "sbom_id": record.id,
        "project_id": proj.id,
        "format": record.format_name,
        "spec_version": record.spec_version,
        "component_count": record.component_count,
        "created_at": record.created_at.isoformat(),
        "document": doc,
    }


@app.get("/api/projects/{project_id}/sbom/latest")
def get_latest_sbom(
    project_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _get_owned_project(db, project_id, user.id)
    record = (
        db.query(SbomRecord)
        .filter(SbomRecord.project_id == proj.id)
        .order_by(desc(SbomRecord.created_at))
        .first()
    )
    if not record:
        return {"sbom_id": None, "document": None}
    return {
        "sbom_id": record.id,
        "project_id": proj.id,
        "format": record.format_name,
        "spec_version": record.spec_version,
        "component_count": record.component_count,
        "created_at": record.created_at.isoformat(),
        "document": record.document,
    }


# ---------------------------------------------------------------------------
# AI Coding Assistant
# ---------------------------------------------------------------------------
@app.get("/api/assistant/status")
async def assistant_status(user: User = Depends(get_current_user)):
    model = await check_ollama_available()
    return {
        "ollama_online": bool(model),
        "active_engine": f"Ollama ({model})" if model else "CodeShield RAG Engine (Ollama offline)",
    }


@app.get("/api/assistant/history")
def assistant_history(
    project_id: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ChatHistory).filter(ChatHistory.user_id == user.id)
    if project_id is not None:
        query = query.filter(ChatHistory.project_id == project_id)
    rows = query.order_by(ChatHistory.created_at).limit(40).all()
    return {
        "messages": [
            {
                "id": r.id,
                "role": r.role,
                "content": r.content,
                "engine": r.engine,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@app.post("/api/assistant/chat")
async def assistant_chat(
    payload: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj_name: Optional[str] = None
    proj_root: Optional[Path] = None
    findings_list: List[Dict[str, Any]] = []

    if payload.project_id is not None:
        proj = _get_owned_project(db, payload.project_id, user.id)
        proj_name = proj.name
        proj_root = Path(proj.storage_path)
        rows = (
            db.query(Finding)
            .filter(Finding.project_id == proj.id)
            .order_by(desc(Finding.created_at))
            .limit(20)
            .all()
        )
        findings_list = [
            {
                "severity": r.severity,
                "title": r.title,
                "file_path": r.file_path,
                "line_number": r.line_number,
                "remediation": r.remediation,
            }
            for r in rows
        ]

    db.add(ChatHistory(
        user_id=user.id,
        project_id=payload.project_id,
        role="user",
        content=payload.message,
        engine="user",
    ))
    db.commit()

    async def event_stream():
        collected_tokens: List[str] = []
        engine_used = "CodeShield RAG Engine"
        async for chunk in stream_ai_response(payload.message, proj_name, proj_root, findings_list):
            if chunk.startswith("data: "):
                try:
                    data = json.loads(chunk[6:].strip())
                    if data.get("type") == "meta":
                        engine_used = data.get("engine", engine_used)
                    elif data.get("type") == "token":
                        collected_tokens.append(data.get("content", ""))
                except json.JSONDecodeError:
                    pass
            yield chunk

        # Persist assistant reply after streaming finishes
        save_db = SessionLocal()
        try:
            save_db.add(ChatHistory(
                user_id=user.id,
                project_id=payload.project_id,
                role="assistant",
                content="".join(collected_tokens),
                engine=engine_used,
            ))
            save_db.commit()
        finally:
            save_db.close()

    return StreamingResponse(event_stream(), media_type="text/event-stream")


# ---------------------------------------------------------------------------
# Security Dashboard & Reports
# ---------------------------------------------------------------------------
@app.get("/api/dashboard/stats")
def dashboard_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = db.query(Project).filter(Project.owner_id == user.id).all()
    project_ids = [p.id for p in projects]

    scans = (
        db.query(ScanRecord)
        .filter((ScanRecord.project_id.in_(project_ids)) | (ScanRecord.project_id.is_(None)))
        .order_by(desc(ScanRecord.created_at))
        .all()
    )
    findings = (
        db.query(Finding)
        .filter(Finding.project_id.in_(project_ids))
        .all()
        if project_ids
        else []
    )
    sbom_count = (
        db.query(SbomRecord).filter(SbomRecord.project_id.in_(project_ids)).count()
        if project_ids
        else 0
    )

    sev_dist = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    for f in findings:
        if f.severity in sev_dist:
            sev_dist[f.severity] += 1

    avg_score = (
        round(sum(p.security_score for p in projects) / len(projects), 1)
        if projects
        else 100.0
    )

    scan_trend = [
        {
            "id": s.id,
            "label": f"#{s.id} {s.scan_type.upper()}",
            "score": s.security_score,
            "issues": s.critical_count + s.high_count + s.medium_count + s.low_count,
            "type": s.scan_type,
            "created_at": s.created_at.isoformat(),
        }
        for s in reversed(scans[:10])
    ]

    activity_feed = [
        {
            "id": s.id,
            "scan_type": s.scan_type,
            "target": s.target,
            "status": s.status,
            "score": s.security_score,
            "summary": s.summary,
            "created_at": s.created_at.isoformat(),
        }
        for s in scans[:8]
    ]

    recommendations = []
    if sev_dist["Critical"] > 0:
        recommendations.append({
            "priority": "Critical",
            "title": f"Remediate {sev_dist['Critical']} Critical Code/Dependency Issue(s)",
            "action": "Inspect Critical findings in Code Analysis and apply parameterized queries or package upgrades.",
        })
    if sev_dist["High"] > 0:
        recommendations.append({
            "priority": "High",
            "title": f"Resolve {sev_dist['High']} High-Severity Exposure(s)",
            "action": "Verify TLS certificate checks, remove unsafe eval/YAML loaders, and patch outdated dependencies.",
        })
    if sbom_count < len(projects):
        recommendations.append({
            "priority": "Medium",
            "title": "Generate CycloneDX SBOMs for All Projects",
            "action": "Ensure every project has an up-to-date CycloneDX 1.5 Bill of Materials for supply-chain visibility.",
        })
    if not recommendations:
        recommendations.append({
            "priority": "Low",
            "title": "Workspace Posture Healthy",
            "action": "Schedule periodic dependency and website security scans to catch newly published CVEs.",
        })

    return {
        "kpis": {
            "total_projects": len(projects),
            "total_scans": len(scans),
            "total_findings": len(findings),
            "sbom_count": sbom_count,
            "overall_security_score": avg_score,
        },
        "severity_distribution": sev_dist,
        "project_scores": [
            {
                "id": p.id,
                "name": p.name,
                "language": p.language,
                "score": p.security_score,
                "file_count": p.file_count,
            }
            for p in projects
        ],
        "scan_trend": scan_trend,
        "activity_feed": activity_feed,
        "recommendations": recommendations,
    }


@app.get("/api/reports")
def list_reports(
    scan_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project_ids = [p.id for p in db.query(Project).filter(Project.owner_id == user.id).all()]
    query = db.query(ScanRecord).filter(
        (ScanRecord.project_id.in_(project_ids)) | (ScanRecord.project_id.is_(None))
    )
    if scan_type and scan_type != "all":
        query = query.filter(ScanRecord.scan_type == scan_type)
    scans = query.order_by(desc(ScanRecord.created_at)).limit(50).all()

    return {
        "reports": [
            {
                "id": s.id,
                "project_id": s.project_id,
                "scan_type": s.scan_type,
                "target": s.target,
                "status": s.status,
                "security_score": s.security_score,
                "critical_count": s.critical_count,
                "high_count": s.high_count,
                "medium_count": s.medium_count,
                "low_count": s.low_count,
                "summary": s.summary,
                "created_at": s.created_at.isoformat(),
            }
            for s in scans
        ]
    }


@app.get("/api/reports/{scan_id}")
def get_report_detail(
    scan_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scan = db.query(ScanRecord).filter(ScanRecord.id == scan_id).first()
    if not scan:
        raise HTTPException(status_code=404, detail="Report not found")
    if scan.project_id is not None:
        _get_owned_project(db, scan.project_id, user.id)

    findings = db.query(Finding).filter(Finding.scan_id == scan.id).all()
    return {
        "id": scan.id,
        "project_id": scan.project_id,
        "scan_type": scan.scan_type,
        "target": scan.target,
        "status": scan.status,
        "security_score": scan.security_score,
        "severity_counts": {
            "Critical": scan.critical_count,
            "High": scan.high_count,
            "Medium": scan.medium_count,
            "Low": scan.low_count,
        },
        "summary": scan.summary,
        "details": scan.details,
        "created_at": scan.created_at.isoformat(),
        "findings": [
            {
                "id": f.id,
                "category": f.category,
                "severity": f.severity,
                "title": f.title,
                "description": f.description,
                "file_path": f.file_path,
                "line_number": f.line_number,
                "code_snippet": f.code_snippet,
                "cwe_id": f.cwe_id,
                "remediation": f.remediation,
            }
            for f in findings
        ],
    }


@app.get("/api/reports/{scan_id}/export")
def export_report(
    scan_id: int,
    format: str = Query("json", pattern="^(json|md)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = get_report_detail(scan_id, user, db)
    if format == "json":
        return JSONResponse(
            content=report,
            headers={"Content-Disposition": f'attachment; filename="codeshield-report-{scan_id}.json"'},
        )

    lines = [
        f"# CodeShield Security Report #{report['id']}",
        "",
        f"- **Target:** {report['target']}",
        f"- **Scan Type:** {report['scan_type'].upper()}",
        f"- **Status:** {report['status']}",
        f"- **Security Score:** {report['security_score']}/100",
        f"- **Timestamp:** {report['created_at']}",
        f"- **Summary:** {report['summary']}",
        "",
        "## Severity Breakdown",
        f"- Critical: {report['severity_counts']['Critical']}",
        f"- High: {report['severity_counts']['High']}",
        f"- Medium: {report['severity_counts']['Medium']}",
        f"- Low: {report['severity_counts']['Low']}",
        "",
        "## Findings & Remediation",
    ]
    if not report["findings"]:
        lines.append("No findings recorded for this scan.")
    for idx, f in enumerate(report["findings"], start=1):
        lines.extend([
            f"### {idx}. [{f['severity']}] {f['title']}",
            f"- **Location:** `{f['file_path']}:{f['line_number']}` ({f['cwe_id']})",
            f"- **Description:** {f['description']}",
            f"- **Remediation:** {f['remediation']}",
            "",
        ])

    return PlainTextResponse(
        content="\n".join(lines),
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="codeshield-report-{scan_id}.md"'},
    )


FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"

if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str):
        requested = FRONTEND_DIST / full_path
        if full_path and requested.is_file():
            return FileResponse(requested)
        return FileResponse(FRONTEND_DIST / "index.html")
