import ast
import re
from pathlib import Path
from typing import Any, Dict, List

SCANNABLE_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".htm",
    ".env", ".yml", ".yaml", ".json", ".sql", ".sh",
}

SEVERITY_WEIGHTS = {
    "Critical": 18,
    "High": 10,
    "Medium": 5,
    "Low": 2,
}


def _snippet(lines: List[str], lineno: int) -> str:
    if 1 <= lineno <= len(lines):
        return lines[lineno - 1].strip()[:220]
    return ""


def _analyze_python_ast(content: str, rel_path: str) -> List[Dict[str, Any]]:
    findings: List[Dict[str, Any]] = []
    lines = content.splitlines()
    try:
        tree = ast.parse(content, filename=rel_path)
    except SyntaxError as exc:
        findings.append({
            "category": "Bug",
            "severity": "High",
            "title": f"Python Syntax Error: {exc.msg}",
            "description": f"Parser failed at line {exc.lineno or 1}: {exc.msg}",
            "file_path": rel_path,
            "line_number": exc.lineno or 1,
            "code_snippet": _snippet(lines, exc.lineno or 1),
            "cwe_id": "CWE-20",
            "remediation": "Fix the syntax error before deploying or executing this module.",
        })
        return findings

    for node in ast.walk(tree):
        # 1. Dangerous calls: eval, exec, pickle.loads, os.system, yaml.load
        if isinstance(node, ast.Call):
            func_name = ""
            if isinstance(node.func, ast.Name):
                func_name = node.func.id
            elif isinstance(node.func, ast.Attribute):
                val = node.func.value
                prefix = val.id if isinstance(val, ast.Name) else ""
                func_name = f"{prefix}.{node.func.attr}" if prefix else node.func.attr

            if func_name in {"eval", "exec"}:
                findings.append({
                    "category": "SAST",
                    "severity": "Critical",
                    "title": f"Arbitrary Code Execution via {func_name}()",
                    "description": f"Using {func_name}() can execute arbitrary attacker-controlled Python code.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-95",
                    "remediation": f"Replace {func_name}() with ast.literal_eval() for data parsing or explicit dispatch logic.",
                })

            elif func_name in {"os.system", "os.popen"}:
                findings.append({
                    "category": "SAST",
                    "severity": "Critical",
                    "title": f"OS Command Injection Risk ({func_name})",
                    "description": "Invoking shell commands via os.system/os.popen exposes the host to command injection.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-78",
                    "remediation": "Use subprocess.run([...], shell=False, check=True) with a fixed argument list.",
                })

            elif func_name.startswith("subprocess.") and any(
                kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True
                for kw in node.keywords
            ):
                findings.append({
                    "category": "SAST",
                    "severity": "Critical",
                    "title": "Subprocess Invoked with shell=True",
                    "description": "Passing shell=True allows shell metacharacter injection if any argument is untrusted.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-78",
                    "remediation": "Pass an argument list and set shell=False.",
                })

            elif func_name in {"pickle.loads", "pickle.load", "marshal.loads"}:
                findings.append({
                    "category": "SAST",
                    "severity": "Critical",
                    "title": f"Insecure Deserialization ({func_name})",
                    "description": "Deserializing untrusted binary payloads with pickle/marshal can trigger remote code execution.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-502",
                    "remediation": "Use JSON or validated Pydantic schemas instead of pickle for external inputs.",
                })

            elif func_name == "yaml.load" and not any(kw.arg == "Loader" for kw in node.keywords):
                findings.append({
                    "category": "SAST",
                    "severity": "High",
                    "title": "Unsafe YAML Deserialization (yaml.load)",
                    "description": "yaml.load() without SafeLoader can instantiate arbitrary Python objects.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-502",
                    "remediation": "Use yaml.safe_load() or pass Loader=yaml.SafeLoader.",
                })

            elif func_name in {"hashlib.md5", "hashlib.sha1"}:
                findings.append({
                    "category": "SAST",
                    "severity": "Medium",
                    "title": f"Weak Cryptographic Hash ({func_name})",
                    "description": "MD5 and SHA-1 are vulnerable to collision attacks and unsuitable for security-sensitive hashing.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-328",
                    "remediation": "Use hashlib.sha256() for integrity or bcrypt/argon2/PBKDF2 for passwords.",
                })

            # SQL injection via f-string or BinOp inside cursor.execute(...)
            elif func_name.endswith(".execute") or func_name == "execute":
                if node.args:
                    arg0 = node.args[0]
                    if isinstance(arg0, (ast.JoinedStr, ast.BinOp)):
                        findings.append({
                            "category": "SAST",
                            "severity": "Critical",
                            "title": "Potential SQL Injection in Query Execution",
                            "description": "SQL statement is dynamically formatted or concatenated instead of parameterized.",
                            "file_path": rel_path,
                            "line_number": node.lineno,
                            "code_snippet": _snippet(lines, node.lineno),
                            "cwe_id": "CWE-89",
                            "remediation": "Use parameterized queries (e.g., cursor.execute('SELECT ... WHERE id = ?', (user_id,))).",
                        })

            # SSL verify=False
            if any(
                kw.arg == "verify" and isinstance(kw.value, ast.Constant) and kw.value.value is False
                for kw in node.keywords
            ):
                findings.append({
                    "category": "SAST",
                    "severity": "High",
                    "title": "TLS Certificate Verification Disabled (verify=False)",
                    "description": "Disabling TLS certificate checks exposes outbound requests to man-in-the-middle interception.",
                    "file_path": rel_path,
                    "line_number": node.lineno,
                    "code_snippet": _snippet(lines, node.lineno),
                    "cwe_id": "CWE-295",
                    "remediation": "Remove verify=False and supply a valid CA bundle if using internal certificates.",
                })

        # 2. Bare except clauses
        elif isinstance(node, ast.ExceptHandler) and node.type is None:
            findings.append({
                "category": "Code Quality",
                "severity": "Low",
                "title": "Bare except: Clause Swallows All Exceptions",
                "description": "Catching all exceptions including KeyboardInterrupt/SystemExit hides bugs and complicates debugging.",
                "file_path": rel_path,
                "line_number": node.lineno,
                "code_snippet": _snippet(lines, node.lineno),
                "cwe_id": "CWE-396",
                "remediation": "Catch specific exception types (e.g., except ValueError as exc:).",
            })

    return findings


PATTERN_RULES = [
    {
        "pattern": re.compile(r"""(?i)(api_key|secret_key|password|passwd|jwt_secret|aws_secret_access_key|private_key)\s*[:=]\s*['"][A-Za-z0-9_\-+=/.]{8,}['"]"""),
        "category": "Secret",
        "severity": "Critical",
        "title": "Hardcoded Secret or Credential Detected",
        "description": "Sensitive credential literal appears directly in source code or configuration.",
        "cwe_id": "CWE-798",
        "remediation": "Move secrets into environment variables or a dedicated secrets manager and rotate exposed keys.",
        "exts": None,
    },
    {
        "pattern": re.compile(r"""(?i)(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,})"""),
        "category": "Secret",
        "severity": "Critical",
        "title": "Exposed Cloud or API Token Pattern",
        "description": "Token matching AWS/GitHub/OpenAI key format found in repository file.",
        "cwe_id": "CWE-798",
        "remediation": "Revoke the token immediately and load credentials from secure runtime environment variables.",
        "exts": None,
    },
    {
        "pattern": re.compile(r"""dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\("""),
        "category": "SAST",
        "severity": "High",
        "title": "Cross-Site Scripting (XSS) Sink Detected",
        "description": "Injecting raw HTML into the DOM without sanitization enables stored or reflected XSS.",
        "cwe_id": "CWE-79",
        "remediation": "Use React JSX escaping or sanitize HTML with DOMPurify before rendering.",
        "exts": {".js", ".jsx", ".ts", ".tsx", ".html", ".htm"},
    },
    {
        "pattern": re.compile(r"""(?i)\beval\s*\(|new\s+Function\s*\("""),
        "category": "SAST",
        "severity": "Critical",
        "title": "Dynamic JavaScript Code Execution (eval/Function)",
        "description": "Evaluating strings as JavaScript allows arbitrary script injection.",
        "cwe_id": "CWE-95",
        "remediation": "Replace eval/new Function with JSON.parse() or structured lookup tables.",
        "exts": {".js", ".jsx", ".ts", ".tsx"},
    },
    {
        "pattern": re.compile(r"""(?i)(allow_origins\s*=\s*\[\s*['"]\*['"]\s*\]|Access-Control-Allow-Origin['":\s]+\*)"""),
        "category": "Misconfiguration",
        "severity": "Medium",
        "title": "Overly Permissive Wildcard CORS Policy",
        "description": "Allowing origin '*' lets any external website query endpoints when combined with weak auth.",
        "cwe_id": "CWE-942",
        "remediation": "Restrict CORS origins to an explicit allowlist of trusted application domains.",
        "exts": None,
    },
    {
        "pattern": re.compile(r"""(?i)\bDEBUG\s*=\s*True\b|app\.run\([^)]*debug\s*=\s*True"""),
        "category": "Misconfiguration",
        "severity": "Medium",
        "title": "Debug Mode Enabled in Application Code",
        "description": "Running frameworks with debug=True can expose interactive tracebacks and internal environment state.",
        "cwe_id": "CWE-489",
        "remediation": "Read debug settings from environment configuration and default to False in production.",
        "exts": {".py", ".env", ".yml", ".yaml"},
    },
    {
        "pattern": re.compile(r"""http://(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[a-zA-Z0-9.-]+"""),
        "category": "Transport",
        "severity": "Low",
        "title": "Plaintext HTTP Endpoint Reference",
        "description": "Unencrypted HTTP URL detected; traffic is susceptible to eavesdropping or tampering.",
        "cwe_id": "CWE-319",
        "remediation": "Upgrade external endpoints to HTTPS with valid TLS certificates.",
        "exts": {".py", ".js", ".jsx", ".ts", ".tsx", ".yml", ".yaml", ".env"},
    },
    {
        "pattern": re.compile(r"""(?i)SELECT\s+.+\s+FROM\s+.+\$\{"""),
        "category": "SAST",
        "severity": "Critical",
        "title": "Template Literal SQL Injection Risk",
        "description": "JavaScript/TypeScript template interpolation inside a SQL query string.",
        "cwe_id": "CWE-89",
        "remediation": "Use parameterized placeholders ($1, ?) via your database client.",
        "exts": {".js", ".jsx", ".ts", ".tsx"},
    },
]


def _analyze_patterns(content: str, rel_path: str, ext: str) -> List[Dict[str, Any]]:
    findings: List[Dict[str, Any]] = []
    lines = content.splitlines()
    for idx, line in enumerate(lines, start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or stripped.startswith("//"):
            continue
        for rule in PATTERN_RULES:
            if rule["exts"] is not None and ext not in rule["exts"]:
                continue
            if rule["pattern"].search(line):
                findings.append({
                    "category": rule["category"],
                    "severity": rule["severity"],
                    "title": rule["title"],
                    "description": rule["description"],
                    "file_path": rel_path,
                    "line_number": idx,
                    "code_snippet": stripped[:220],
                    "cwe_id": rule["cwe_id"],
                    "remediation": rule["remediation"],
                })
    return findings


def analyze_project_directory(project_root: Path) -> Dict[str, Any]:
    all_findings: List[Dict[str, Any]] = []
    scanned_files: List[Dict[str, Any]] = []
    total_lines = 0

    if not project_root.exists():
        return {
            "files_scanned": 0,
            "total_lines": 0,
            "findings": [],
            "severity_counts": {"Critical": 0, "High": 0, "Medium": 0, "Low": 0},
            "security_score": 100.0,
            "scanned_files": [],
        }

    for path in sorted(project_root.rglob("*")):
        if not path.is_file():
            continue
        if any(part in {".git", "node_modules", "__pycache__", ".venv", "dist", "build"} for part in path.parts):
            continue
        ext = path.suffix.lower()
        if ext not in SCANNABLE_EXTENSIONS and path.name not in {"Dockerfile", ".env"}:
            continue
        try:
            content = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue

        rel_path = path.relative_to(project_root).as_posix()
        line_count = len(content.splitlines())
        total_lines += line_count

        file_findings: List[Dict[str, Any]] = []
        if ext == ".py":
            file_findings.extend(_analyze_python_ast(content, rel_path))
        file_findings.extend(_analyze_patterns(content, rel_path, ext))

        # Deduplicate same file+line+title
        seen = set()
        deduped = []
        for f in file_findings:
            key = (f["file_path"], f["line_number"], f["title"])
            if key not in seen:
                seen.add(key)
                deduped.append(f)

        all_findings.extend(deduped)
        scanned_files.append({
            "file_path": rel_path,
            "lines": line_count,
            "issues": len(deduped),
        })

    counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    penalty = 0
    for f in all_findings:
        sev = f["severity"]
        if sev in counts:
            counts[sev] += 1
        penalty += SEVERITY_WEIGHTS.get(sev, 2)

    score = max(12.0, round(100.0 - min(88.0, penalty * 0.9), 1))
    return {
        "files_scanned": len(scanned_files),
        "total_lines": total_lines,
        "findings": all_findings,
        "severity_counts": counts,
        "security_score": score,
        "scanned_files": scanned_files,
    }
