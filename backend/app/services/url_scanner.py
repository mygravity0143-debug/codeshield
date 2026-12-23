import socket
import ssl
from typing import Any, Dict, List
from urllib.parse import urlparse

import httpx

RECOMMENDED_HEADERS = [
    {
        "header": "Strict-Transport-Security",
        "severity": "High",
        "desc": "HSTS enforces HTTPS connections and protects against protocol downgrade attacks.",
    },
    {
        "header": "Content-Security-Policy",
        "severity": "High",
        "desc": "CSP mitigates Cross-Site Scripting (XSS) and unauthorized script injection.",
    },
    {
        "header": "X-Frame-Options",
        "severity": "Medium",
        "desc": "Prevents clickjacking by restricting iframe embedding.",
    },
    {
        "header": "X-Content-Type-Options",
        "severity": "Medium",
        "desc": "Stops browsers from MIME-sniffing responses away from declared Content-Type.",
    },
    {
        "header": "Referrer-Policy",
        "severity": "Low",
        "desc": "Controls how much referrer information is included with cross-origin requests.",
    },
    {
        "header": "Permissions-Policy",
        "severity": "Low",
        "desc": "Restricts access to sensitive browser APIs like camera, microphone, and geolocation.",
    },
]


async def scan_website_url(raw_url: str) -> Dict[str, Any]:
    url = raw_url.strip()
    if not url.startswith(("http://", "https://")):
        url = "https://" + url

    parsed = urlparse(url)
    hostname = parsed.hostname or ""
    port = parsed.port or (443 if parsed.scheme == "https" else 80)

    if not hostname:
        return {
            "url": url,
            "status": "failed",
            "reachable": False,
            "error": "Invalid URL: hostname could not be parsed.",
            "security_score": 0.0,
            "checks": [],
            "findings": [],
            "severity_counts": {"Critical": 0, "High": 0, "Medium": 0, "Low": 0},
        }

    checks: List[Dict[str, Any]] = []
    findings: List[Dict[str, Any]] = []
    counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}

    # 1. DNS Resolution Check
    resolved_ips: List[str] = []
    try:
        infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
        resolved_ips = sorted({info[4][0] for info in infos})
        checks.append({
            "name": "DNS Resolution",
            "status": "pass",
            "detail": f"Resolved {hostname} -> {', '.join(resolved_ips[:3])}",
        })
    except Exception as exc:
        checks.append({
            "name": "DNS Resolution",
            "status": "fail",
            "detail": f"DNS resolution failed: {exc}",
        })

    # 2. HTTPS / SSL Certificate Check
    ssl_info: Dict[str, Any] = {"enabled": parsed.scheme == "https"}
    if parsed.scheme == "https":
        try:
            ctx = ssl.create_default_context()
            with socket.create_connection((hostname, port), timeout=4.0) as sock:
                with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                    cert = ssock.getpeercert()
                    tls_version = ssock.version()
                    ssl_info.update({
                        "valid": True,
                        "tls_version": tls_version,
                        "expires": cert.get("notAfter", "Unknown") if cert else "Unknown",
                        "issuer": dict(x[0] for x in cert.get("issuer", [])) if cert else {},
                    })
                    checks.append({
                        "name": "SSL/TLS Certificate",
                        "status": "pass",
                        "detail": f"Valid certificate ({tls_version}), expires {ssl_info['expires']}",
                    })
        except Exception as exc:
            ssl_info["valid"] = False
            ssl_info["error"] = str(exc)
            checks.append({
                "name": "SSL/TLS Certificate",
                "status": "fail",
                "detail": f"TLS handshake/verification failed: {exc}",
            })
            counts["High"] += 1
            findings.append({
                "category": "SSL",
                "severity": "High",
                "title": "TLS/SSL Handshake or Certificate Issue",
                "description": f"Could not verify TLS certificate for {hostname}: {exc}",
                "file_path": url,
                "line_number": 0,
                "code_snippet": f"TLS {hostname}:{port}",
                "cwe_id": "CWE-295",
                "remediation": "Verify certificate chain, hostname SAN match, and network reachability.",
            })
    else:
        checks.append({
            "name": "HTTPS Encryption",
            "status": "warn",
            "detail": "Target uses plaintext HTTP instead of HTTPS.",
        })
        counts["High"] += 1
        findings.append({
            "category": "SSL",
            "severity": "High",
            "title": "Target Uses Unencrypted HTTP",
            "description": "Traffic to this URL is not encrypted with TLS.",
            "file_path": url,
            "line_number": 0,
            "code_snippet": url,
            "cwe_id": "CWE-319",
            "remediation": "Enable HTTPS with TLS 1.2+ and redirect HTTP traffic to HTTPS.",
        })

    # 3. HTTP Security Headers & Misconfigurations
    headers_report: List[Dict[str, Any]] = []
    http_status = None
    reachable = False
    connection_error = None

    try:
        async with httpx.AsyncClient(timeout=5.0, follow_redirects=True) as client:
            resp = await client.get(url)
            reachable = True
            http_status = resp.status_code
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}

            checks.append({
                "name": "HTTP Reachability",
                "status": "pass",
                "detail": f"Responded with HTTP {http_status} ({str(resp.url)})",
            })

            for item in RECOMMENDED_HEADERS:
                h_lower = item["header"].lower()
                present = h_lower in resp_headers
                headers_report.append({
                    "header": item["header"],
                    "present": present,
                    "value": resp_headers.get(h_lower, ""),
                    "severity": item["severity"],
                })
                if not present:
                    sev = item["severity"]
                    counts[sev] += 1
                    findings.append({
                        "category": "Header",
                        "severity": sev,
                        "title": f"Missing Security Header: {item['header']}",
                        "description": item["desc"],
                        "file_path": url,
                        "line_number": 0,
                        "code_snippet": f"HTTP {http_status} missing {item['header']}",
                        "cwe_id": "CWE-693",
                        "remediation": f"Configure your web server or reverse proxy to emit {item['header']}.",
                    })

            # Server banner disclosure
            server_hdr = resp_headers.get("server")
            if server_hdr and any(ch.isdigit() for ch in server_hdr):
                counts["Low"] += 1
                findings.append({
                    "category": "Misconfiguration",
                    "severity": "Low",
                    "title": f"Server Version Banner Exposed ({server_hdr})",
                    "description": "Exposing exact server versions aids targeted exploit reconnaissance.",
                    "file_path": url,
                    "line_number": 0,
                    "code_snippet": f"Server: {server_hdr}",
                    "cwe_id": "CWE-200",
                    "remediation": "Strip or obfuscate the Server version header in production.",
                })

            passed_headers = sum(1 for h in headers_report if h["present"])
            checks.append({
                "name": "Security Headers",
                "status": "pass" if passed_headers >= 4 else "warn",
                "detail": f"{passed_headers}/{len(RECOMMENDED_HEADERS)} recommended security headers present",
            })

    except Exception as exc:
        connection_error = str(exc)
        checks.append({
            "name": "HTTP Reachability",
            "status": "fail",
            "detail": f"Target unreachable from scanner environment: {connection_error}",
        })

    if not reachable:
        # Honest reporting: never claim a passing security score when target could not be scanned
        return {
            "url": url,
            "hostname": hostname,
            "status": "failed",
            "reachable": False,
            "http_status": None,
            "error": f"Target could not be reached ({connection_error}).",
            "dns_ips": resolved_ips,
            "ssl": ssl_info,
            "headers": headers_report,
            "checks": checks,
            "findings": findings,
            "severity_counts": counts,
            "security_score": 0.0,
        }

    penalty = (
        counts["Critical"] * 22
        + counts["High"] * 14
        + counts["Medium"] * 8
        + counts["Low"] * 4
    )
    score = max(18.0, round(100.0 - min(82.0, penalty), 1))

    return {
        "url": url,
        "hostname": hostname,
        "status": "completed",
        "reachable": True,
        "http_status": http_status,
        "error": None,
        "dns_ips": resolved_ips,
        "ssl": ssl_info,
        "headers": headers_report,
        "checks": checks,
        "findings": findings,
        "severity_counts": counts,
        "security_score": score,
    }
