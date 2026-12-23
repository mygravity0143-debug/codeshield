from datetime import datetime, timezone
import uuid
from typing import Any, Dict, List


def generate_cyclonedx_sbom(
    project_name: str,
    project_version: str,
    dependencies: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Generate a CycloneDX 1.5 compliant Software Bill of Materials (SBOM)."""
    serial_number = f"urn:uuid:{uuid.uuid4()}"
    root_ref = f"pkg:generic/{project_name.lower().replace(' ', '-')}@{project_version}"

    components = []
    dep_links = []
    child_refs = []

    for pkg in dependencies:
        name = pkg["name"]
        version = pkg.get("version") or "0.0.0"
        ecosystem = pkg.get("ecosystem", "PyPI").lower()
        purl_type = "pypi" if ecosystem == "pypi" else "npm"
        bom_ref = f"pkg:{purl_type}/{name}@{version}"
        child_refs.append(bom_ref)

        vuln_count = len(pkg.get("vulnerabilities", []))
        components.append({
            "type": "library",
            "bom-ref": bom_ref,
            "name": name,
            "version": version,
            "purl": bom_ref,
            "scope": "required",
            "properties": [
                {"name": "codeshield:ecosystem", "value": pkg.get("ecosystem", "PyPI")},
                {"name": "codeshield:source_file", "value": pkg.get("source_file", "manifest")},
                {"name": "codeshield:outdated", "value": str(pkg.get("outdated", False)).lower()},
                {"name": "codeshield:vulnerabilities", "value": str(vuln_count)},
            ],
        })
        dep_links.append({
            "ref": bom_ref,
            "dependsOn": [],
        })

    sbom_doc = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "serialNumber": serial_number,
        "version": 1,
        "metadata": {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "tools": [
                {
                    "vendor": "CodeShield",
                    "name": "CodeShield SBOM Engine",
                    "version": "1.0.0",
                }
            ],
            "component": {
                "type": "application",
                "bom-ref": root_ref,
                "name": project_name,
                "version": project_version,
            },
        },
        "components": components,
        "dependencies": [
            {
                "ref": root_ref,
                "dependsOn": child_refs,
            },
            *dep_links,
        ],
    }
    return sbom_doc
