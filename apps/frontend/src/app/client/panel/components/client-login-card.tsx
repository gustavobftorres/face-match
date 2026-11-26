import { FormEvent, useRef, useState } from "react";
import { Lock, LogIn } from "lucide-react";
import { ApiError, createChallenge, loginWithGoogle, loginWithPassword } from "@/lib/tenant-api";
import { ClientBrandMark } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";

type GoogleIdentityApi = {
  initialize: (config: {
    client_id: string;
    nonce: string;
    ux_mode: "popup";
    callback: (response: { credential: string }) => void;
  }) => void;
  renderButton: (container: HTMLElement, options: { theme: string; size: string; text: string }) => void;
};

function getGoogleIdentity(): GoogleIdentityApi | undefined {
  return (window as unknown as { google?: { accounts?: { id?: GoogleIdentityApi } } }).google?.accounts?.id;
}

let googleScriptPromise: Promise<void> | undefined;

function loadGoogleIdentity(): Promise<void> {
  if (getGoogleIdentity()) return Promise.resolve();
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        googleScriptPromise = undefined;
        reject(new Error("Google indisponível"));
      };
      document.head.appendChild(script);
    });
  }
  return googleScriptPromise;
}

interface ClientLoginCardProps {
  clientName: string;
  theme: ClientThemeConfig;
  onAuthenticated: () => void;
}

export function ClientLoginCard({ clientName, theme, onAuthenticated }: ClientLoginCardProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState("");
  const [googleNotice, setGoogleNotice] = useState("");
  const googleButtonRef = useRef<HTMLDivElement>(null);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();

  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await loginWithPassword(email.trim(), password);
      setPassword("");
      onAuthenticated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("E-mail ou senha inválidos para este cliente.");
      } else if (err instanceof ApiError && err.status === 403) {
        setError("Origem não autorizada para autenticação.");
      } else {
        setError("Não foi possível entrar agora. Tente novamente.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareGoogle = async () => {
    setError("");
    setGoogleNotice("");
    if (!googleClientId) {
      setGoogleNotice("Configure VITE_GOOGLE_CLIENT_ID para habilitar o login com Google.");
      return;
    }
    setGoogleBusy(true);
    try {
      const [{ nonce }] = await Promise.all([createChallenge(), loadGoogleIdentity()]);
      const googleId = getGoogleIdentity();
      if (!googleId || !googleButtonRef.current) {
        throw new Error("Google indisponível");
      }
      googleButtonRef.current.replaceChildren();
      googleId.initialize({
        client_id: googleClientId,
        nonce,
        ux_mode: "popup",
        callback: ({ credential }) => {
          setGoogleBusy(true);
          void loginWithGoogle(credential)
            .then(() => onAuthenticated())
            .catch(() => setError("Não foi possível autenticar com esta conta Google."))
            .finally(() => setGoogleBusy(false));
        },
      });
      googleId.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        text: "signin_with",
      });
      setGoogleNotice("Escolha sua conta Google autorizada abaixo.");
    } catch {
      setError("Não foi possível iniciar o login com Google. Use e-mail e senha ou tente novamente.");
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div
      className={`mx-auto max-w-md border p-6 sm:p-8 shadow-[0_24px_60px_-28px_rgba(15,17,21,0.16)] ${theme.cardRadiusClass}`}
      style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
    >
      <div className="flex items-center gap-3 mb-5">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-2xl border"
          style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
        >
          <ClientBrandMark themeKey={theme.key} size={24} />
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider" style={{ color: theme.inkMuted }}>
            Painel do cliente
          </p>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: theme.ink }}>
            {clientName}
          </h1>
        </div>
      </div>

      <p className="text-sm leading-relaxed mb-6" style={{ color: theme.inkMuted }}>
        Acesso exclusivo para criar eventos, vincular pastas do Google Drive e gerenciar a identidade visual.
      </p>

      <form onSubmit={(event) => void handlePasswordSubmit(event)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="client-email" className="block text-xs font-medium" style={{ color: theme.ink }}>
            E-mail do cliente
          </label>
          <input
            id="client-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nome@empresa.com"
            className="w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.canvasBg,
              color: theme.ink,
            }}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="client-password" className="block text-xs font-medium" style={{ color: theme.ink }}>
            Senha
          </label>
          <input
            id="client-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Sua senha"
            className="w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.canvasBg,
              color: theme.ink,
            }}
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] rounded-xl px-3.5 py-2.5">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || googleBusy}
          className={`w-full h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-medium transition-opacity disabled:opacity-50 cursor-pointer ${theme.buttonRadiusClass}`}
          style={{ backgroundColor: theme.primary, color: theme.primaryText }}
        >
          <Lock className="h-4 w-4" />
          <span>{busy ? "Entrando..." : "Entrar com e-mail e senha"}</span>
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1" style={{ backgroundColor: theme.border }} />
        <span className="text-xs" style={{ color: theme.inkMuted }}>
          ou
        </span>
        <div className="h-px flex-1" style={{ backgroundColor: theme.border }} />
      </div>

      <div className="space-y-3">
        <button
          type="button"
          disabled={busy || googleBusy}
          onClick={() => void handlePrepareGoogle()}
          className={`w-full h-11 px-4 inline-flex items-center justify-center gap-2 border text-sm font-medium transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer ${theme.buttonRadiusClass}`}
          style={{
            borderColor: theme.border,
            backgroundColor: theme.canvasBg,
            color: theme.ink,
          }}
        >
          <LogIn className="h-4 w-4" />
          <span>{googleBusy ? "Preparando Google..." : "Entrar com Google"}</span>
        </button>

        {googleNotice && (
          <p className="text-xs text-center" style={{ color: theme.inkMuted }}>
            {googleNotice}
          </p>
        )}

        <div ref={googleButtonRef} className="flex justify-center" />
      </div>
    </div>
  );
}
