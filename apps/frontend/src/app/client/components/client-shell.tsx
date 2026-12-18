import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Instagram, ShieldCheck } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
import { inferClientSlugFromHost, rememberCanvasColor, resolveHubUrl } from "@/lib/host";
import { ClientFooterBand, ClientLogo, FaceMatchMark } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";
import { ClientThemeConfig } from "@/themes/types";

interface ClientShellProps {
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  children: React.ReactNode;
}

export function ClientShell({ tenant, theme, children }: ClientShellProps) {
  const location = useLocation();
  const isPanel = location.pathname.startsWith("/painel") || location.pathname.startsWith("/manage");
  const hubUrl = import.meta.env.VITE_STANDALONE_CLIENT === "true" ? "/" : tenant?.hub_url || resolveHubUrl();
  const inferredSlug = tenant?.slug || inferClientSlugFromHost() || theme.key;
  const displayName = tenant?.name || inferredSlug;
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    if (tenant) {
      rememberCanvasColor(theme.canvasBg);
    }
  }, [tenant, theme.canvasBg]);

  return (
    <div
      className="min-h-[100dvh] flex flex-col"
      style={{ backgroundColor: tenant ? theme.canvasBg : undefined, color: theme.ink }}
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
              title="Face Match"
              onMouseEnter={() => prefetchOrigin(hubUrl)}
              onClick={(event) => navigateWithTransition(event, hubUrl, "#FCF9F2")}
              className="inline-flex items-center gap-2 shrink-0 hover:opacity-75 transition-opacity"
            >
              <FaceMatchMark size={26} />
            </a>

            <span className="h-4 w-px shrink-0" style={{ backgroundColor: theme.border }} />

            <Link
              to="/"
              className="inline-flex items-center gap-2.5 min-w-0 hover:opacity-85 transition-opacity"
            >
              <ClientLogo
                slug={inferredSlug}
                logoUrl={tenant?.branding.logo_url}
                name={tenant?.name}
                size={32}
              />
              <span
                className={`text-base font-medium truncate ${
                  theme.isMonoMeta ? "font-mono uppercase tracking-wider text-sm" : "tracking-[-0.025em]"
                }`}
                style={{ color: theme.ink }}
              >
                {displayName}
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
                className="inline-flex items-center justify-center h-9 w-9 sm:w-auto sm:px-3.5 gap-1.5 rounded-full border text-xs font-medium transition-opacity hover:opacity-80"
                style={{ borderColor: theme.border, color: theme.inkMuted, backgroundColor: theme.surfaceBg }}
              >
                <Instagram className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Instagram</span>
              </a>
            )}

            {isPanel && (
              <Link
                to="/"
                className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs sm:text-sm font-medium transition-opacity hover:opacity-90 whitespace-nowrap ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.ink, color: theme.surfaceBg }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Ver eventos</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full pb-16">{children}</main>

      <footer
        className="mt-14 sm:mt-20 border-t"
        style={{ borderColor: theme.border, backgroundColor: `${theme.surfaceBg}A6` }}
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="space-y-2.5 max-w-sm">
              <div className="flex items-center gap-2.5">
                <ClientLogo
                  slug={inferredSlug}
                  logoUrl={tenant?.branding.logo_url}
                  name={tenant?.name}
                  size={28}
                />
                <span
                  className={`text-sm font-semibold ${
                    theme.isMonoMeta ? "font-mono uppercase tracking-wider" : "tracking-[-0.02em]"
                  }`}
                  style={{ color: theme.ink }}
                >
                  {displayName}
                </span>
              </div>
              {(tenant?.tagline || theme.footerLine) && (
                <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                  {tenant?.tagline || theme.footerLine}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 md:gap-6">
              <div
                className="inline-flex items-start gap-2 rounded-xl border px-3.5 py-2.5 max-w-xs"
                style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
              >
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" style={{ color: theme.primary }} />
                <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                  Selfies processadas apenas em tempo real para localizar suas fotos, sem armazenamento (LGPD).
                </p>
              </div>

              {tenant?.instagram_url && (
                <a
                  href={tenant.instagram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium hover:opacity-75 transition-opacity shrink-0"
                  style={{ color: theme.ink }}
                >
                  <Instagram className="h-3.5 w-3.5" />
                  <span>Instagram</span>
                </a>
              )}
            </div>
          </div>

          <div
            className="pt-5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px]"
            style={{ borderColor: theme.border, color: theme.inkMuted }}
          >
            <span>
              © {currentYear} {displayName}. Todos os direitos reservados.
            </span>

            <a
              href={hubUrl}
              onMouseEnter={() => prefetchOrigin(hubUrl)}
              onClick={(event) => navigateWithTransition(event, hubUrl, "#FCF9F2")}
              className="inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity"
              style={{ color: theme.inkMuted }}
            >
              <span>Tecnologia</span>
              <FaceMatchMark size={16} />
              <strong style={{ color: theme.ink }}>Face Match</strong>
            </a>
          </div>
        </div>

        <ClientFooterBand theme={theme} />
      </footer>
    </div>
  );
}
