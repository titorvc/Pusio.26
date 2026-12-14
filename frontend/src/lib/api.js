const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, detail) {
    super(detail || `Error HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

export async function apiRequest(path, { method = "GET", body, token } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  if (res.status === 204) return null;

  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { detail: text };
  }

  if (!res.ok) {
    let rawDetail = parsed && parsed.detail;
    let detail = `Error HTTP ${res.status}`;
    if (typeof rawDetail === "string" && rawDetail.trim()) {
      detail = rawDetail;
    } else if (Array.isArray(rawDetail)) {
      detail = rawDetail
        .map((e) => (typeof e === "string" ? e : e?.msg || JSON.stringify(e)))
        .filter(Boolean)
        .join(" · ");
    } else if (rawDetail && typeof rawDetail === "object") {
      detail = rawDetail.message || JSON.stringify(rawDetail);
    }
    throw new ApiError(res.status, detail);
  }
  return parsed;
}
