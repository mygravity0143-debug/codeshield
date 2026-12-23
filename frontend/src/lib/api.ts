const API_BASE = "/api";

export function getStoredToken(): string | null {
  return localStorage.getItem("codeshield_token");
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem("codeshield_token", token);
  } else {
    localStorage.removeItem("codeshield_token");
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
        message = data.detail[0].msg;
      }
    } catch {
      // ignore non-json errors
    }
    throw new Error(message);
  }

  return (await resp.json()) as T;
}

export function uploadWithProgress<T>(
  path: string,
  files: FileList | File[],
  onProgress: (pct: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    Array.from(files).forEach((file) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      form.append("files", file, rel);
    });

    xhr.open("POST", `${API_BASE}${path}`);
    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText) as T);
      } else {
        try {
          const parsed = JSON.parse(xhr.responseText);
          reject(new Error(parsed.detail || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(form);
  });
}

export async function streamAssistantChat(
  message: string,
  projectId: number | null,
  onMeta: (meta: { engine: string; sources: string[] }) => void,
  onToken: (token: string) => void,
  onDone: () => void
): Promise<void> {
  const token = getStoredToken();
  const resp = await fetch(`${API_BASE}/assistant/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, project_id: projectId }),
  });

  if (!resp.ok || !resp.body) {
    throw new Error(`AI Assistant request failed (${resp.status})`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const raw = line.slice(6).trim();
      if (!raw) continue;
      try {
        const evt = JSON.parse(raw);
        if (evt.type === "meta") {
          onMeta({ engine: evt.engine || "CodeShield AI", sources: evt.sources || [] });
        } else if (evt.type === "token") {
          onToken(evt.content || "");
        } else if (evt.type === "done") {
          onDone();
        }
      } catch {
        // ignore partial JSON chunk
      }
    }
  }
}

export async function downloadReportFile(scanId: number, format: "json" | "md"): Promise<void> {
  const token = getStoredToken();
  const resp = await fetch(`${API_BASE}/reports/${scanId}/export?format=${format}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    throw new Error(`Failed to export report (${resp.status})`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `codeshield-report-${scanId}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
