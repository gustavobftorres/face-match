import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LogOut, Palette, FolderKanban } from "lucide-react";
import { toast } from "sonner";
import {
  AdminBranding,
  AdminEvent,
  ApiError,
  getAdminAccess,
  getAdminBranding,
  getSession,
  getTenant,
  listAdminEvents,
  logout,
  SessionInfo,
  Tenant,
} from "@/lib/tenant-api";
import { inferClientSlugFromHost } from "@/lib/host";
import { resolveClientTheme, resolveThemeByKey } from "@/themes/registry";
import { ClientShell } from "@/app/client/components/client-shell";
import { ClientLoginCard } from "./components/client-login-card";
import { EventDriveManager } from "./components/event-drive-manager";
import { BrandingSettingsCard } from "./components/branding-settings-card";

type PanelPhase = "loading" | "login" | "denied" | "ready" | "notfound" | "error";

export default function ClientPanelPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [phase, setPhase] = useState<PanelPhase>("loading");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const eventRequest = useRef(0);
  const [branding, setBranding] = useState<AdminBranding | null>(null);
  const [activeTab, setActiveTab] = useState<"events" | "branding">("events");

  const theme = useMemo(
    () => (tenant ? resolveClientTheme(tenant) : resolveThemeByKey(inferClientSlugFromHost())),
    [tenant]
  );

  const loadPanel = useCallback(async () => {
    setPhase("loading");
    try {
      const tenantData = await getTenant();
      setTenant(tenantData);
      document.title = `Painel · ${tenantData.name}`;
      let sessionData: SessionInfo;
      try {
        sessionData = await getSession();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setSession(null);
          setPhase("login");
          return;
        }
        throw error;
      }
      setSession(sessionData);
      try {
        await getAdminAccess();
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          setPhase("denied");
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          setPhase("login");
          return;
        }
        throw error;
      }
      const [eventsRes, brandingRes] = await Promise.all([listAdminEvents(), getAdminBranding()]);
      setEvents(eventsRes.events);
      setBranding(brandingRes);
      setPhase("ready");
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setPhase("notfound");
      } else {
        setPhase("error");
      }
    }
  }, []);

  const refreshEventsOnly = useCallback(async () => {
    const request = ++eventRequest.current;
    try {
      const res = await listAdminEvents();
      if (request === eventRequest.current) setEvents(res.events);
    } catch (error) {
      if (request === eventRequest.current && error instanceof ApiError && error.status === 401) {
        setSession(null);
        setPhase("login");
      }
    }
  }, []);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  const hasIndexing = events.some((item) => item.drive_index_run?.state === "indexing");

  useEffect(() => {
    if (phase !== "ready" || !hasIndexing) return;
    let cancelled = false;
    const poll = async () => {
      await refreshEventsOnly();
      if (!cancelled) timer = setTimeout(poll, 4000);
    };
    let timer = setTimeout(poll, 4000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, hasIndexing, refreshEventsOnly]);

  const handleLogout = async () => {
    try {
      await logout();
      ++eventRequest.current;
      setSession(null);
      setEvents([]);
      setPhase("login");
      toast.success("Sessão encerrada.");
    } catch {
      setSession(null);
      setPhase("login");
    }
  };

  return (
    <ClientShell tenant={tenant} theme={theme}>
      <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-10 sm:pt-14">
        {phase === "loading" && (
          <div className="py-16 text-center text-sm" style={{ color: theme.inkMuted }}>
            Carregando painel do cliente...
          </div>
        )}

        {phase === "notfound" && (
          <div className="py-16 text-center">
            <h1 className="text-2xl font-semibold">Cliente não encontrado</h1>
            <p className="mt-2 text-sm opacity-75">Verifique o subdomínio acessado.</p>
          </div>
        )}

        {phase === "error" && (
          <div className="py-16 text-center space-y-3">
            <h1 className="text-xl font-semibold">Não foi possível carregar o painel</h1>
            <button
              type="button"
              onClick={() => void loadPanel()}
              className={`h-10 px-5 text-sm font-medium cursor-pointer ${theme.buttonRadiusClass}`}
              style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
            >
              Tentar novamente
            </button>
          </div>
        )}

        {phase === "login" && (
          <ClientLoginCard
            clientName={tenant?.name || "Cliente"}
            clientSlug={tenant?.slug || inferClientSlugFromHost() || undefined}
            clientLogoUrl={tenant?.branding.logo_url}
            theme={theme}
            onAuthenticated={() => void loadPanel()}
          />
        )}

        {phase === "denied" && (
          <div
            className="mx-auto max-w-md rounded-2xl border p-8 text-center space-y-4"
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <h1 className="text-xl font-semibold">Acesso restrito</h1>
            <p className="text-sm" style={{ color: theme.inkMuted }}>
              A conta {session?.email || "autenticada"} não possui permissão de administrador para{" "}
              <strong>{tenant?.name}</strong>.
            </p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className={`h-10 px-5 text-sm font-medium cursor-pointer ${theme.buttonRadiusClass}`}
              style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
            >
              Trocar de conta
            </button>
          </div>
        )}

        {phase === "ready" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider" style={{ color: theme.inkMuted }}>
                  Painel de controle · {session?.email || "Cliente autenticado"}
                </p>
                <h1 className="mt-1 text-3xl font-semibold tracking-[-0.03em]" style={{ color: theme.ink }}>
                  {tenant?.name}
                </h1>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("events")}
                  className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs sm:text-sm font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                  style={{
                    backgroundColor: activeTab === "events" ? theme.ink : theme.surfaceBg,
                    color: activeTab === "events" ? theme.surfaceBg : theme.ink,
                    border: `1px solid ${theme.border}`,
                  }}
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  <span>Eventos e Drives</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("branding")}
                  className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs sm:text-sm font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                  style={{
                    backgroundColor: activeTab === "branding" ? theme.ink : theme.surfaceBg,
                    color: activeTab === "branding" ? theme.surfaceBg : theme.ink,
                    border: `1px solid ${theme.border}`,
                  }}
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>Identidade</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                  style={{ borderColor: theme.border, color: theme.inkMuted, backgroundColor: theme.surfaceBg }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sair</span>
                </button>
              </div>
            </div>

            {activeTab === "events" ? (
              <EventDriveManager
                events={events}
                theme={theme}
                onRefresh={() => void refreshEventsOnly()}
                onExpired={() => {
                  setSession(null);
                  setPhase("login");
                }}
              />
            ) : branding ? (
              <BrandingSettingsCard
                branding={branding}
                theme={theme}
                onUpdated={(next) => {
                  setBranding(next);
                  void getTenant().then(setTenant).catch(() => undefined);
                }}
                onExpired={() => {
                  setSession(null);
                  setPhase("login");
                }}
              />
            ) : null}
          </div>
        )}
      </div>
    </ClientShell>
  );
}
