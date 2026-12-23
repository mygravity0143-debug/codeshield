import io
import zipfile
from fastapi.testclient import TestClient

from app.main import app


def test_full_codeshield_workflow():
    with TestClient(app) as client:
        # 1. Health check
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "healthy"

        # 2. Demo Login
        login = client.post(
            "/api/auth/login",
            json={"email": "hello@codeshield.dev", "password": "CodeShield123"},
        )
        assert login.status_code == 200
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # 3. Dashboard stats from seeded real scans
        stats = client.get("/api/dashboard/stats", headers=headers)
        assert stats.status_code == 200
        kpis = stats.json()["kpis"]
        assert kpis["total_projects"] >= 2
        assert kpis["total_findings"] > 0

        # 4. Create project & upload ZIP
        created = client.post(
            "/api/projects",
            headers=headers,
            json={"name": "TestAuditApp", "description": "Pytest audit target", "language": "Python"},
        )
        assert created.status_code == 201
        pid = created.json()["id"]

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w") as zf:
            zf.writestr("src/vuln.py", 'import os\nos.system("ls")\nAPI_KEY = "sk_test_1234567890abcdef"\n')
            zf.writestr("requirements.txt", "pyyaml==5.3.1\nrequests==2.31.0\n")
        zip_buf.seek(0)

        upload = client.post(
            f"/api/projects/{pid}/upload",
            headers=headers,
            files=[("files", ("bundle.zip", zip_buf.getvalue(), "application/zip"))],
        )
        assert upload.status_code == 200
        assert upload.json()["uploaded_count"] == 2

        # 5. Run SAST Code Analysis
        sast = client.post(f"/api/projects/{pid}/analyze", headers=headers)
        assert sast.status_code == 200
        assert sast.json()["severity_counts"]["Critical"] >= 2

        # 6. Smart Debugger
        dbg = client.post(
            "/api/debug/analyze",
            headers=headers,
            json={"code": 'x = eval("1+2")\nif x == None:\n    pass\n', "language": "python"},
        )
        assert dbg.status_code == 200
        dbg_data = dbg.json()
        assert dbg_data["issue_count"] >= 2
        assert dbg_data["has_changes"] is True
        assert "ast.literal_eval" in dbg_data["corrected_code"]

        # 7. Dependency Scan & CycloneDX SBOM
        dep = client.post(f"/api/projects/{pid}/dependencies", headers=headers)
        assert dep.status_code == 200
        assert len(dep.json()["packages"]) == 2

        sbom = client.post(f"/api/projects/{pid}/sbom", headers=headers)
        assert sbom.status_code == 200
        assert sbom.json()["document"]["bomFormat"] == "CycloneDX"
        assert sbom.json()["component_count"] == 2

        # 8. AI Assistant SSE stream & URL Scanner (offline/unreachable honesty check)
        ai_status = client.get("/api/assistant/status", headers=headers)
        assert ai_status.status_code == 200
        assert "active_engine" in ai_status.json()

        with client.stream(
            "POST",
            "/api/assistant/chat",
            headers=headers,
            json={"message": "Summarize vulnerabilities", "project_id": pid},
        ) as stream_resp:
            assert stream_resp.status_code == 200
            body = "".join(stream_resp.iter_text())
            assert '"type": "token"' in body
            assert '"type": "done"' in body

        url_res = client.post(
            "/api/url-scan",
            headers=headers,
            json={"url": "http://127.0.0.1:59999", "project_id": pid},
        )
        assert url_res.status_code == 200
        assert url_res.json()["reachable"] is False
        assert url_res.json()["security_score"] == 0.0

        # 9. Reports & Export
        reports = client.get("/api/reports", headers=headers)
        assert reports.status_code == 200
        rid = reports.json()["reports"][0]["id"]
        export_md = client.get(f"/api/reports/{rid}/export?format=md", headers=headers)
        assert export_md.status_code == 200
        assert "CodeShield Security Report" in export_md.text

        # 10. Clean up created test project
        deleted = client.delete(f"/api/projects/{pid}", headers=headers)
        assert deleted.status_code == 200
