import json
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

import httpx
from packaging.version import Version, InvalidVersion

from app.config import OSV_API_URL

# Curated advisory intelligence used when OSV API is unreachable or as supplemental CVE metadata
LOCAL_ADVISORY_DB: Dict[str, List[Dict[str, str]]] = {
    "requests": [
        {
            "id": "GHSA-j8r2-6x86-q33q",
            "max_affected": "2.31.0",
            "fixed_in": "2.32.0",
            "severity": "Medium",
            "summary": "Session verify=False or .netrc credential leak across redirects in older requests releases.",
        }
    ],
    "pyyaml": [
        {
            "id": "CVE-2020-14343",
            "max_affected": "5.3.1",
            "fixed_in": "5.4.0",
            "severity": "Critical",
            "summary": "Arbitrary code execution via FullLoader/yaml.load on untrusted YAML input.",
        }
    ],
    "pillow": [
        {
            "id": "CVE-2023-50447",
            "max_affected": "10.1.0",
            "fixed_in": "10.2.0",
            "severity": "Critical",
            "summary": "Arbitrary code execution via PIL.ImageMath.eval environment parameter.",
        }
    ],
    "fastapi": [
        {
            "id": "CVE-2024-24762",
            "max_affected": "0.109.0",
            "fixed_in": "0.109.1",
            "severity": "High",
            "summary": "ReDoS vulnerability in multipart boundary parsing via python-multipart.",
        }
    ],
    "django": [
        {
            "id": "CVE-2024-27351",
            "max_affected": "4.2.10",
            "fixed_in": "4.2.11",
            "severity": "High",
            "summary": "Potential regular expression denial-of-service in Truncator.words().",
        }
    ],
    "flask": [
        {
            "id": "CVE-2023-30861",
            "max_affected": "2.2.4",
            "fixed_in": "2.2.5",
            "severity": "High",
            "summary": "Possible disclosure of permanent session cookie due to missing Vary: Cookie header.",
        }
    ],
    "urllib3": [
        {
            "id": "CVE-2023-45803",
            "max_affected": "2.0.6",
            "fixed_in": "2.0.7",
            "severity": "Medium",
            "summary": "Request body not stripped after redirect from 303 status.",
        }
    ],
    "lodash": [
        {
            "id": "CVE-2021-23337",
            "max_affected": "4.17.20",
            "fixed_in": "4.17.21",
            "severity": "High",
            "summary": "Command injection via template function in lodash < 4.17.21.",
        }
    ],
    "axios": [
        {
            "id": "CVE-2023-45857",
            "max_affected": "1.5.1",
            "fixed_in": "1.6.0",
            "severity": "Medium",
            "summary": "Inadvertent exposure of XSRF-TOKEN header to third-party hosts.",
        }
    ],
    "express": [
        {
            "id": "CVE-2024-29041",
            "max_affected": "4.19.1",
            "fixed_in": "4.19.2",
            "severity": "Medium",
            "summary": "Open redirect vulnerability in malformed URLs passed to res.location/res.redirect.",
        }
    ],
    "jsonwebtoken": [
        {
            "id": "CVE-2022-23529",
            "max_affected": "8.5.1",
            "fixed_in": "9.0.0",
            "severity": "Critical",
            "summary": "Insecure key retrieval in jwt.verify allowing remote code execution.",
        }
    ],
}

LATEST_KNOWN_VERSIONS: Dict[str, str] = {
    "requests": "2.32.3",
    "pyyaml": "6.0.2",
    "pillow": "10.4.0",
    "fastapi": "0.115.0",
    "django": "5.1.1",
    "flask": "3.0.3",
    "urllib3": "2.2.3",
    "pydantic": "2.9.2",
    "sqlalchemy": "2.0.35",
    "lodash": "4.17.21",
    "axios": "1.7.7",
    "express": "4.21.0",
    "jsonwebtoken": "9.0.2",
    "react": "18.3.1",
}


def _parse_version_safe(ver: str) -> Tuple[bool, Any]:
    cleaned = re.sub(r"^[~^=<>!]+", "", ver.strip())
    cleaned = cleaned.split(",")[0].strip()
    try:
        return True, Version(cleaned)
    except InvalidVersion:
        return False, cleaned


def _parse_requirements_txt(content: str, rel_path: str) -> List[Dict[str, str]]:
    deps = []
    for raw in content.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        match = re.match(r"^([A-Za-z0-9_.\-]+)\s*([=<>!~]+)?\s*([A-Za-z0-9_.\-]+)?", line)
        if match:
            name = match.group(1).lower()
            ver = match.group(3) or "latest"
            deps.append({
                "name": name,
                "version": ver,
                "ecosystem": "PyPI",
                "source_file": rel_path,
            })
    return deps


def _parse_package_json(content: str, rel_path: str) -> List[Dict[str, str]]:
    deps = []
    try:
        data = json.loads(content)
    except json.JSONDecodeError:
        return deps
    for section in ("dependencies", "devDependencies"):
        block = data.get(section)
        if isinstance(block, dict):
            for name, ver in block.items():
                cleaned = str(ver).lstrip("^~>=< ")
                deps.append({
                    "name": name.lower(),
                    "version": cleaned or "latest",
                    "ecosystem": "npm",
                    "source_file": rel_path,
                })
    return deps


def extract_dependencies(project_root: Path) -> List[Dict[str, str]]:
    all_deps: List[Dict[str, str]] = []
    if not project_root.exists():
        return all_deps

    for path in sorted(project_root.rglob("*")):
        if not path.is_file():
            continue
        if any(part in {"node_modules", ".venv", "__pycache__", ".git"} for part in path.parts):
            continue
        rel = path.relative_to(project_root).as_posix()
        if path.name == "requirements.txt":
            all_deps.extend(_parse_requirements_txt(path.read_text(encoding="utf-8", errors="replace"), rel))
        elif path.name == "package.json":
            all_deps.extend(_parse_package_json(path.read_text(encoding="utf-8", errors="replace"), rel))

    # Deduplicate by (name, ecosystem)
    unique: Dict[Tuple[str, str], Dict[str, str]] = {}
    for d in all_deps:
        unique[(d["name"], d["ecosystem"])] = d
    return list(unique.values())


def _severity_from_osv(vuln: Dict[str, Any]) -> str:
    db_spec = vuln.get("database_specific") or {}
    sev = str(db_spec.get("severity", "")).title()
    if sev in {"Critical", "High", "Medium", "Low"}:
        return sev
    for s in vuln.get("severity", []):
        score_str = str(s.get("score", ""))
        if "CVSS" in str(s.get("type", "")):
            return "High"
        try:
            num = float(score_str)
            if num >= 9.0:
                return "Critical"
            if num >= 7.0:
                return "High"
            if num >= 4.0:
                return "Medium"
            return "Low"
        except ValueError:
            pass
    return "Medium"


async def scan_project_dependencies(project_root: Path, project_name: str = "Project") -> Dict[str, Any]:
    deps = extract_dependencies(project_root)
    if not deps:
        return {
            "packages": [],
            "findings": [],
            "severity_counts": {"Critical": 0, "High": 0, "Medium": 0, "Low": 0},
            "security_score": 100.0,
            "data_source": "No manifest files detected",
            "graph": {"nodes": [], "edges": []},
        }

    osv_used = False
    osv_results: List[Dict[str, Any]] = []
    queries = []
    for d in deps:
        q: Dict[str, Any] = {"package": {"name": d["name"], "ecosystem": d["ecosystem"]}}
        if d["version"] and d["version"] != "latest":
            q["version"] = d["version"]
        queries.append(q)

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.post(OSV_API_URL, json={"queries": queries})
            if resp.status_code == 200:
                osv_results = resp.json().get("results", [])
                osv_used = True
    except Exception:
        osv_used = False

    enriched_packages: List[Dict[str, Any]] = []
    findings: List[Dict[str, Any]] = []
    counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}

    for idx, pkg in enumerate(deps):
        name = pkg["name"]
        ver = pkg["version"]
        pkg_vulns: List[Dict[str, Any]] = []

        # 1. Check OSV API results if available
        if osv_used and idx < len(osv_results):
            for v in osv_results[idx].get("vulns", [])[:5]:
                sev = _severity_from_osv(v)
                pkg_vulns.append({
                    "id": v.get("id", "OSV-UNKNOWN"),
                    "severity": sev,
                    "summary": v.get("summary") or v.get("details", "Known vulnerability reported by OSV.")[:180],
                    "fixed_in": "See OSV advisory",
                })

        # 2. Check Local Advisory DB (offline fallback or supplement when no OSV hit)
        if not pkg_vulns and name in LOCAL_ADVISORY_DB:
            ok_v, parsed_v = _parse_version_safe(ver)
            for adv in LOCAL_ADVISORY_DB[name]:
                ok_max, parsed_max = _parse_version_safe(adv["max_affected"])
                if ok_v and ok_max and parsed_v <= parsed_max:
                    pkg_vulns.append({
                        "id": adv["id"],
                        "severity": adv["severity"],
                        "summary": adv["summary"],
                        "fixed_in": adv["fixed_in"],
                    })

        # Check outdated status
        latest = LATEST_KNOWN_VERSIONS.get(name)
        outdated = False
        if latest and ver != "latest":
            ok_v, pv = _parse_version_safe(ver)
            ok_l, pl = _parse_version_safe(latest)
            if ok_v and ok_l and pv < pl:
                outdated = True

        for v in pkg_vulns:
            sev = v["severity"]
            if sev in counts:
                counts[sev] += 1
            findings.append({
                "category": "Dependency",
                "severity": sev,
                "title": f"{name}@{ver} — {v['id']}",
                "description": v["summary"],
                "file_path": pkg["source_file"],
                "line_number": 1,
                "code_snippet": f"{name}=={ver}",
                "cwe_id": "CWE-1104",
                "remediation": f"Upgrade {name} to version {v['fixed_in']} or newer.",
            })

        enriched_packages.append({
            **pkg,
            "latest_known": latest or ver,
            "outdated": outdated,
            "vulnerabilities": pkg_vulns,
            "highest_severity": (
                pkg_vulns[0]["severity"] if pkg_vulns else "Safe"
            ),
        })

    # Build dependency graph
    nodes = [
        {
            "id": "root",
            "label": project_name,
            "type": "root",
            "severity": "Safe",
            "ecosystem": "Root",
        }
    ]
    edges = []
    for pkg in enriched_packages:
        node_id = f"{pkg['ecosystem']}:{pkg['name']}"
        nodes.append({
            "id": node_id,
            "label": f"{pkg['name']}@{pkg['version']}",
            "name": pkg["name"],
            "version": pkg["version"],
            "type": "package",
            "ecosystem": pkg["ecosystem"],
            "severity": pkg["highest_severity"],
            "vuln_count": len(pkg["vulnerabilities"]),
            "outdated": pkg["outdated"],
        })
        edges.append({"source": "root", "target": node_id})

    penalty = (
        counts["Critical"] * 20
        + counts["High"] * 12
        + counts["Medium"] * 6
        + counts["Low"] * 2
    )
    score = max(15.0, round(100.0 - min(85.0, penalty), 1))

    return {
        "packages": enriched_packages,
        "findings": findings,
        "severity_counts": counts,
        "security_score": score,
        "data_source": "OSV API (live)" if osv_used else "Local Advisory DB (OSV offline/sandboxed)",
        "graph": {"nodes": nodes, "edges": edges},
    }
