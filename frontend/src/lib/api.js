const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 10000;

export class ApiError extends Error {
  constructor(status, detail, { isTimeout = false } = {}) {
    super(detail || `Error HTTP ${status}`);
    this.status = status;
    this.detail = detail;
    this.isTimeout = isTimeout;
  }
}

export async function apiRequest(
  path,
  { method = "GET", body, token, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}
) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  let timedOut = false;
  const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, effectiveTimeout);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  let res;
  let text = "";
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    if (res.status === 204) return null;
    text = await res.text();
  } catch (err) {
    if (timedOut || err?.name === "AbortError") {
      throw new ApiError(
        408,
        timedOut
          ? "La conexión tardó demasiado. Verifica tu red o intenta de nuevo."
          : "La petición fue cancelada.",
        { isTimeout: timedOut }
      );
    }
    throw new ApiError(0, "No se pudo conectar con el servidor. Verifica tu conexión.");
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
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
