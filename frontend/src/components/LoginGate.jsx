import React, { useState } from "react";
import { Sun, Moon } from "lucide-react";
import { signInWithGoogle } from "../lib/supabase";

function readUrlOAuthError() {
  if (typeof window === "undefined") return "";
  const rawHash = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
  const candidates = [window.location.search, rawHash ? `?${rawHash}` : ""];
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const params = new URLSearchParams(raw);
      const desc = params.get("error_description") || params.get("error");
      if (desc && desc.trim()) {
        return desc.trim();
      }
    } catch {
      // ignore malformed URL params
    }
  }
  return "";
}

export default function LoginGate({ theme, onToggleTheme, errorMessage }) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState(() => readUrlOAuthError());
  const displayError = errorMessage || localError;

  async function handleGoogleLogin() {
    setLocalError("");
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err?.message || "No se pudo iniciar sesión con Google. Intenta de nuevo.");
      setBusy(false);
    }
  }

  return (
    <div className="login-gate-wrap">
      <div className="login-pass-card login-minimal-card">
        <button
          type="button"
          className="icon-btn login-minimal-theme-btn"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          aria-label="Cambiar tema"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <div className="login-minimal-head">
          <span className="bento-eyebrow">Posada Chelem &middot; 19 Dic 2026</span>
          <h1 className="brand-mark login-minimal-brand">
            Pusio<span className="brand-dot">.26</span>
          </h1>
          <p className="login-minimal-desc">
            Organiza el itinerario por votación, aparta qué llevar, coordina coches y divide gastos en Chelem Puerto.
          </p>
        </div>

        {displayError && (
          <div className="login-minimal-error" role="alert">
            {displayError}
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary login-google-btn"
          onClick={handleGoogleLogin}
          disabled={busy}
        >
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
            <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
            <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
            <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
          </svg>
          <span>{busy ? "Abriendo Google..." : "Entrar con Google"}</span>
        </button>

        <p className="login-minimal-footnote">
          Acceso exclusivo con tu cuenta Google de invitado.
        </p>
      </div>
    </div>
  );
}
