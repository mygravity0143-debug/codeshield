import asyncio
from pathlib import Path
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import PROJECTS_DIR
from app.database import User, Project, ScanRecord, Finding, SbomRecord
from app.services.code_analyzer import analyze_project_directory
from app.services.dependency_scanner import scan_project_dependencies
from app.services.sbom_generator import generate_cyclonedx_sbom


SAMPLE_PROJECTS = [
    {
        "name": "FinGuard Payment API",
        "description": "FastAPI payment microservice with SQLite ledger, webhook processor, and dependency manifest.",
        "language": "Python",
        "files": {
            "app/main.py": '''from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import sqlite3
import subprocess

app = FastAPI(title="FinGuard API")
DEBUG = True
API_SECRET = "sk_live_finguard_9988776655443322"

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/users/{user_id}")
def get_user(user_id: str):
    conn = sqlite3.connect("ledger.db")
    cur = conn.cursor()
    cur.execute(f"SELECT id, email, balance FROM users WHERE id = '{user_id}'")
    return {"user": cur.fetchone()}

@app.post("/diagnostics/ping")
def ping_host(host: str):
    subprocess.run(f"ping -c 1 {host}", shell=True)
    return {"status": "ok"}
''',
            "app/crypto_utils.py": '''import hashlib
import requests
import yaml

def legacy_checksum(payload: bytes) -> str:
    return hashlib.md5(payload).hexdigest()

def fetch_partner_rates(url: str):
    return requests.get(url, verify=False, timeout=5).json()

def parse_config(raw_yaml: str):
    return yaml.load(raw_yaml)
''',
            "requirements.txt": """fastapi==0.109.0
requests==2.31.0
pyyaml==5.3.1
uvicorn==0.30.0
pydantic==2.9.2
""",
            "README.md": """# FinGuard Payment API
Internal payment processing service for account lookups and partner rate synchronization.
""",
        },
    },
    {
        "name": "ShopPulse Storefront",
        "description": "React & Node.js storefront portal with product rendering and API utilities.",
        "language": "TypeScript",
        "files": {
            "src/components/ProductPreview.tsx": '''import React from "react";

export function ProductPreview({ htmlDescription }: { htmlDescription: string }) {
  const renderFormula = (expr: string) => eval(expr);
  return (
    <div className="product-card">
      <div dangerouslySetInnerHTML={{ __html: htmlDescription }} />
      <span>{renderFormula("2 + 2")}</span>
    </div>
  );
}
''',
            "src/api/client.ts": '''export async function fetchCatalog() {
  const res = await fetch("http://api.shoppulse.internal/v1/catalog");
  return res.json();
}
''',
            "package.json": """{
  "name": "shoppulse-storefront",
  "version": "1.4.2",
  "dependencies": {
    "react": "18.3.1",
    "axios": "1.5.1",
    "lodash": "4.17.20",
    "express": "4.19.1"
  }
}
""",
        },
    },
]


def _write_project_files(project_dir: Path, files: dict) -> tuple[int, int]:
    file_count = 0
    total_lines = 0
    for rel, content in files.items():
        target = project_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        file_count += 1
        total_lines += len(content.splitlines())
    return file_count, total_lines


async def seed_initial_data(db: Session) -> None:
    """Seed demo account and real scanned sample projects if the database is empty."""
    existing_user = db.query(User).filter(User.email == "alex@codeshield.dev").first()
    if existing_user:
        return

    demo_user = User(
        email="alex@codeshield.dev",
        full_name="Alex Mercer",
        role="Lead Security Architect",
        password_hash=hash_password("CodeShield!2026"),
    )
    db.add(demo_user)
    db.commit()
    db.refresh(demo_user)

    for idx, sample in enumerate(SAMPLE_PROJECTS, start=1):
        proj_dir = PROJECTS_DIR / f"proj_{demo_user.id}_{idx}"
        proj_dir.mkdir(parents=True, exist_ok=True)
        file_count, total_lines = _write_project_files(proj_dir, sample["files"])

        project = Project(
            owner_id=demo_user.id,
            name=sample["name"],
            description=sample["description"],
            language=sample["language"],
            storage_path=str(proj_dir),
            file_count=file_count,
            total_lines=total_lines,
        )
        db.add(project)
        db.commit()
        db.refresh(project)

        # Run real SAST code analysis
        sast = analyze_project_directory(proj_dir)
        sast_counts = sast["severity_counts"]
        sast_scan = ScanRecord(
            project_id=project.id,
            scan_type="code",
            target=project.name,
            status="completed",
            security_score=sast["security_score"],
            critical_count=sast_counts["Critical"],
            high_count=sast_counts["High"],
            medium_count=sast_counts["Medium"],
            low_count=sast_counts["Low"],
            summary=f"Analyzed {sast['files_scanned']} files ({sast['total_lines']} lines)",
            details={"scanned_files": sast["scanned_files"]},
        )
        db.add(sast_scan)
        db.commit()
        db.refresh(sast_scan)

        for f in sast["findings"]:
            db.add(Finding(scan_id=sast_scan.id, project_id=project.id, **f))

        # Run real dependency scan (offline local fallback during fast startup, live OSV on manual scan)
        dep_res = await scan_project_dependencies(proj_dir, project.name)
        dep_counts = dep_res["severity_counts"]
        dep_scan = ScanRecord(
            project_id=project.id,
            scan_type="dependency",
            target=project.name,
            status="completed",
            security_score=dep_res["security_score"],
            critical_count=dep_counts["Critical"],
            high_count=dep_counts["High"],
            medium_count=dep_counts["Medium"],
            low_count=dep_counts["Low"],
            summary=f"Scanned {len(dep_res['packages'])} dependencies ({dep_res['data_source']})",
            details={"packages": dep_res["packages"], "graph": dep_res["graph"], "data_source": dep_res["data_source"]},
        )
        db.add(dep_scan)
        db.commit()
        db.refresh(dep_scan)

        for f in dep_res["findings"]:
            db.add(Finding(scan_id=dep_scan.id, project_id=project.id, **f))

        # Generate initial CycloneDX SBOM
        sbom_doc = generate_cyclonedx_sbom(project.name, "1.0.0", dep_res["packages"])
        db.add(SbomRecord(
            project_id=project.id,
            format_name="CycloneDX",
            spec_version="1.5",
            component_count=len(sbom_doc["components"]),
            document=sbom_doc,
        ))

        project.security_score = round((sast["security_score"] + dep_res["security_score"]) / 2.0, 1)
        db.commit()
