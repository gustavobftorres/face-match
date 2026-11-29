import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Instagram, Lock } from "lucide-react";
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
  const prefersReducedMotion = useReducedMotion();
  const location = useLocation();
  const isPanel = location.pathname.startsWith("/painel") || location.pathname.startsWith("/manage");
  const hubUrl = tenant?.hub_url || resolveHubUrl();
  const inferredSlug = tenant?.slug || inferClientSlugFromHost() || theme.key;

  useEffect(() => {
    if (tenant) {
      rememberCanvasColor(theme.canvasBg);
    }
  }, [tenant, theme.canvasBg]);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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
                {tenant?.name || inferredSlug}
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
        <ClientFooterBand theme={theme} />
      </footer>
    </motion.div>
  );
}
