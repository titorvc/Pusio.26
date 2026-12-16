const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 15000;
const RETRYABLE_STATUSES = new Set([0, 408, 502, 503, 504]);

export class ApiError extends Error {
  constructor(status, detail, { isTimeout = false } = {}) {
    super(detail || `Error HTTP ${status}`);
    this.status = status;
    this.detail = detail;
    this.isTimeout = isTimeout;
  }
}

let warmupStarted = false;

/**
 * Dispara un ping silencioso a /api/health para despertar Render en segundo plano
 * antes de que el usuario termine de iniciar sesión.
 */
export function warmUpServer() {
  if (warmupStarted || typeof fetch !== "function") return;
  warmupStarted = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  fetch(`${API_BASE}/api/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: controller.signal
  })
    .catch(() => {
      // Silencioso: si falla o se aborta, el bootstrap principal manejará el reintento.
    })
    .finally(() => clearTimeout(timer));
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError(408, "La petición fue cancelada."));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError(408, "La petición fue cancelada."));
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function singleRequest(path, { method, body, token, timeoutMs, signal }) {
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
          ? "El servidor tardó demasiado en responder. Intenta de nuevo."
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

export async function apiRequest(
  path,
  {
    method = "GET",
    body,
    token,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    retries = 0,
    retryDelayMs = 1800,
    onRetry
  } = {}
) {
  let attempt = 0;
  while (true) {
    try {
      return await singleRequest(path, { method, body, token, timeoutMs, signal });
    } catch (err) {
      const canRetry =
        attempt < retries &&
        !signal?.aborted &&
        err instanceof ApiError &&
        RETRYABLE_STATUSES.has(err.status);
      if (!canRetry) throw err;
      attempt += 1;
      if (typeof onRetry === "function") onRetry(attempt, err);
      await sleep(retryDelayMs * attempt, signal);
    }
  }
}
