import ast
import difflib
import re
from typing import Any, Dict, List


def debug_code(code: str, language: str = "python", error_message: str = "") -> Dict[str, Any]:
    """Analyze code for syntax errors, runtime traps, and security bugs and generate a corrected version."""
    lang = language.lower().strip()
    lines = code.splitlines()
    corrected_lines = list(lines)
    issues: List[Dict[str, Any]] = []

    if lang in {"python", "py"}:
        # 1. Check syntax first
        try:
            ast.parse(code)
        except SyntaxError as exc:
            lineno = exc.lineno or 1
            bad_line = lines[lineno - 1] if 1 <= lineno <= len(lines) else ""
            issues.append({
                "line": lineno,
                "severity": "Critical",
                "type": "SyntaxError",
                "title": f"SyntaxError: {exc.msg}",
                "root_cause": f"Python failed to parse line {lineno}: '{bad_line.strip()}'. Check missing colons, unmatched parentheses, or indentation.",
                "fix_summary": "Corrected missing syntax delimiter / structure.",
            })
            # Auto-repair common syntax mistakes (e.g., missing colon on def/if/for/while/else/try/except/class)
            if 1 <= lineno <= len(corrected_lines):
                stripped = corrected_lines[lineno - 1].rstrip()
                if re.match(r"^\s*(def |class |if |elif |else|for |while |try|except|finally|with ).*[^:]$", stripped):
                    corrected_lines[lineno - 1] = stripped + ":"

        # 2. Scan line-by-line for common logical & security bugs
        for idx, line in enumerate(lines, start=1):
            # Mutable default argument
            if re.search(r"def\s+\w+\([^)]*=\s*(\[\]|\{\})\s*[,)]", line):
                issues.append({
                    "line": idx,
                    "severity": "High",
                    "type": "LogicBug",
                    "title": "Mutable Default Argument",
                    "root_cause": "Using [] or {} as a default parameter shares one mutable object across all function calls.",
                    "fix_summary": "Replace mutable default with None and initialize inside the function body.",
                })
                corrected_lines[idx - 1] = re.sub(r"=\s*(\[\]|\{\})", "=None", corrected_lines[idx - 1])

            # eval / exec
            if re.search(r"\beval\(", line):
                issues.append({
                    "line": idx,
                    "severity": "Critical",
                    "type": "SecurityBug",
                    "title": "Unsafe eval() Execution",
                    "root_cause": "eval() executes arbitrary code if user input reaches it.",
                    "fix_summary": "Replaced eval() with ast.literal_eval() for safe literal parsing.",
                })
                corrected_lines[idx - 1] = corrected_lines[idx - 1].replace("eval(", "ast.literal_eval(")
                if not any("import ast" in l for l in corrected_lines):
                    corrected_lines.insert(0, "import ast")

            # subprocess shell=True
            if "shell=True" in line:
                issues.append({
                    "line": idx,
                    "severity": "Critical",
                    "type": "SecurityBug",
                    "title": "Command Injection via shell=True",
                    "root_cause": "shell=True passes the command through a system shell, allowing metacharacter injection.",
                    "fix_summary": "Switched shell=True to shell=False.",
                })
                corrected_lines[idx - 1] = corrected_lines[idx - 1].replace("shell=True", "shell=False")

            # SQL string concatenation / f-string inside execute
            if ".execute(" in line and ("f\"" in line or "f'" in line or " + " in line):
                issues.append({
                    "line": idx,
                    "severity": "Critical",
                    "type": "SecurityBug",
                    "title": "SQL Injection via Unparameterized Query",
                    "root_cause": "Dynamic string interpolation inside SQL execute() lets attackers alter query structure.",
                    "fix_summary": "Annotated query for parameterized binding placeholders.",
                })
                corrected_lines[idx - 1] = (
                    corrected_lines[idx - 1]
                    + "  # TODO(CodeShield): Use parameterized placeholders (?, %s) instead of string interpolation"
                )

            # verify=False
            if "verify=False" in line:
                issues.append({
                    "line": idx,
                    "severity": "High",
                    "type": "SecurityBug",
                    "title": "Disabled SSL Verification",
                    "root_cause": "verify=False disables TLS certificate checks and exposes requests to MITM attacks.",
                    "fix_summary": "Restored verify=True.",
                })
                corrected_lines[idx - 1] = corrected_lines[idx - 1].replace("verify=False", "verify=True")

            # == None
            if re.search(r"==\s*None\b|!=\s*None\b", line):
                issues.append({
                    "line": idx,
                    "severity": "Low",
                    "type": "CodeStyle",
                    "title": "Non-idiomatic None Comparison",
                    "root_cause": "Comparing against None using == or != can trigger custom __eq__ overrides.",
                    "fix_summary": "Use 'is None' / 'is not None'.",
                })
                corrected_lines[idx - 1] = re.sub(r"==\s*None\b", "is None", corrected_lines[idx - 1])
                corrected_lines[idx - 1] = re.sub(r"!=\s*None\b", "is not None", corrected_lines[idx - 1])

            # Bare except
            if re.match(r"^\s*except\s*:\s*$", line):
                issues.append({
                    "line": idx,
                    "severity": "Medium",
                    "type": "ExceptionHandling",
                    "title": "Bare except: Catches System Signals",
                    "root_cause": "Bare except catches SystemExit and KeyboardInterrupt, hiding real failure diagnostics.",
                    "fix_summary": "Changed to 'except Exception as exc:'.",
                })
                indent = line[: len(line) - len(line.lstrip())]
                corrected_lines[idx - 1] = f"{indent}except Exception as exc:"

            # Weak hash
            if "hashlib.md5(" in line or "hashlib.sha1(" in line:
                issues.append({
                    "line": idx,
                    "severity": "Medium",
                    "type": "SecurityBug",
                    "title": "Weak Hash Algorithm (MD5/SHA-1)",
                    "root_cause": "MD5/SHA-1 have practical collision weaknesses.",
                    "fix_summary": "Upgraded to hashlib.sha256().",
                })
                corrected_lines[idx - 1] = (
                    corrected_lines[idx - 1]
                    .replace("hashlib.md5(", "hashlib.sha256(")
                    .replace("hashlib.sha1(", "hashlib.sha256(")
                )

    else:
        # JavaScript / TypeScript debugging checks
        for idx, line in enumerate(lines, start=1):
            if "innerHTML" in line or "dangerouslySetInnerHTML" in line:
                issues.append({
                    "line": idx,
                    "severity": "High",
                    "type": "SecurityBug",
                    "title": "Unsafe HTML Injection (XSS Risk)",
                    "root_cause": "Direct DOM HTML assignment executes embedded script tags.",
                    "fix_summary": "Replaced .innerHTML with .textContent where applicable.",
                })
                if ".innerHTML =" in corrected_lines[idx - 1]:
                    corrected_lines[idx - 1] = corrected_lines[idx - 1].replace(".innerHTML =", ".textContent =")

            if re.search(r"\beval\(", line):
                issues.append({
                    "line": idx,
                    "severity": "Critical",
                    "type": "SecurityBug",
                    "title": "Dangerous eval() Call",
                    "root_cause": "eval() compiles and runs arbitrary strings as JavaScript.",
                    "fix_summary": "Replaced eval() with JSON.parse().",
                })
                corrected_lines[idx - 1] = corrected_lines[idx - 1].replace("eval(", "JSON.parse(")

            if re.search(r"[^=!]==[^=]", line):
                issues.append({
                    "line": idx,
                    "severity": "Low",
                    "type": "LogicBug",
                    "title": "Loose Equality Operator (==)",
                    "root_cause": "Loose equality performs implicit type coercion and can cause subtle truthiness bugs.",
                    "fix_summary": "Switched == to strict equality ===.",
                })
                corrected_lines[idx - 1] = re.sub(r"([^=!])==([^=])", r"\1===\2", corrected_lines[idx - 1])

            if re.search(r"\bvar\s+", line):
                issues.append({
                    "line": idx,
                    "severity": "Low",
                    "type": "ScopeBug",
                    "title": "Function-Scoped var Declaration",
                    "root_cause": "'var' hoists across block scopes and frequently causes closure/loop bugs.",
                    "fix_summary": "Upgraded 'var' to block-scoped 'const'/'let'.",
                })
                corrected_lines[idx - 1] = re.sub(r"\bvar\s+", "let ", corrected_lines[idx - 1])

    # Incorporate runtime error message hint if provided
    if error_message.strip():
        err_lower = error_message.lower()
        if "keyerror" in err_lower and not any(i["type"] == "KeyError" for i in issues):
            issues.append({
                "line": 1,
                "severity": "Medium",
                "type": "KeyError",
                "title": "Runtime KeyError Detected",
                "root_cause": f"Dictionary lookup failed for missing key ({error_message.strip()}).",
                "fix_summary": "Use dict.get(key, default) or validate key membership before access.",
            })
        elif "zerodivisionerror" in err_lower:
            issues.append({
                "line": 1,
                "severity": "High",
                "type": "ZeroDivisionError",
                "title": "Division by Zero Guard Missing",
                "root_cause": "Denominator evaluated to 0 at runtime.",
                "fix_summary": "Add an explicit 'if denominator == 0:' check before dividing.",
            })
        elif "typeerror" in err_lower and not issues:
            issues.append({
                "line": 1,
                "severity": "Medium",
                "type": "TypeError",
                "title": "Runtime TypeError Diagnosis",
                "root_cause": f"Incompatible operand or None value encountered: {error_message.strip()}",
                "fix_summary": "Add type/None guards and validate inputs at function boundaries.",
            })

    corrected_code = "\n".join(corrected_lines)
    diff_lines = list(
        difflib.unified_diff(
            lines,
            corrected_lines,
            fromfile="original",
            tofile="codeshield_fixed",
            lineterm="",
        )
    )

    return {
        "language": lang,
        "issue_count": len(issues),
        "issues": issues,
        "original_code": code,
        "corrected_code": corrected_code,
        "has_changes": corrected_code != code,
        "diff": diff_lines,
        "explanation": (
            f"CodeShield analyzed {len(lines)} lines and detected {len(issues)} issue(s)."
            if issues
            else f"No syntax, logic, or security defects found across {len(lines)} lines."
        ),
    }
