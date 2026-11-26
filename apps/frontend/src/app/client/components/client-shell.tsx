import React from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Instagram, Lock } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
import { resolveHubUrl } from "@/lib/host";
import { ClientBrandMark, ClientFooterBand } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";

interface ClientShellProps {
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  children: React.ReactNode;
}

export function ClientShell({ tenant, theme, children }: ClientShellProps) {
  const location = useLocation();
  const isPanel = location.pathname.startsWith("/painel") || location.pathname.startsWith("/manage");
  const hubUrl = tenant?.hub_url || resolveHubUrl();

  return (
    <div
      className="min-h-[100dvh] flex flex-col"
      style={{ backgroundColor: theme.canvasBg, color: theme.ink }}
    >
      <header
        className="sticky top-0 z-40 h-16 border-b backdrop-blur-md"
        style={{
          borderColor: theme.border,
          backgroundColor: `${theme.canvasBg}EB`,
        }}
      >
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href={hubUrl}
              title="Voltar ao Hub Face Match"
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-opacity hover:opacity-80 shrink-0"
              style={{ borderColor: theme.border, color: theme.inkMuted, backgroundColor: theme.surfaceBg }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Hub</span>
            </a>

            <Link
              to="/"
              className="inline-flex items-center gap-2.5 min-w-0 hover:opacity-85 transition-opacity"
            >
              {tenant?.branding.logo_url ? (
                <img
                  src={tenant.branding.logo_url}
                  alt={tenant.name}
                  className="h-8 w-8 rounded-lg object-contain bg-white border"
                  style={{ borderColor: theme.border }}
                />
              ) : (
                <ClientBrandMark themeKey={theme.key} size={28} className="shrink-0" />
              )}
              <span
                className={`text-base font-semibold truncate ${
                  theme.isMonoMeta ? "font-mono uppercase tracking-wider text-sm" : "tracking-[-0.025em]"
                }`}
                style={{ color: theme.ink }}
              >
                {tenant?.name || "Face Match"}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {tenant?.instagram_url && (
              <a
                href={tenant.instagram_url}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                className="inline-flex items-center justify-center h-9 w-9 sm:w-auto sm:px-3 gap-1.5 rounded-full border text-xs font-medium transition-opacity hover:opacity-80"
                style={{ borderColor: theme.border, color: theme.inkMuted, backgroundColor: theme.surfaceBg }}
              >
                <Instagram className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Instagram</span>
              </a>
            )}

            <Link
              to={isPanel ? "/" : "/painel"}
              className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs sm:text-sm font-medium transition-opacity hover:opacity-90 whitespace-nowrap ${theme.buttonRadiusClass}`}
              style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
            >
              {!isPanel && <Lock className="h-3.5 w-3.5 opacity-80" />}
              <span>{isPanel ? "Ver eventos" : "Área do cliente"}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full pb-16">{children}</main>

      <footer className="mt-14 sm:mt-20">
        <ClientFooterBand themeKey={theme.key} footerLine={theme.footerLine} />
      </footer>
    </div>
  );
}
