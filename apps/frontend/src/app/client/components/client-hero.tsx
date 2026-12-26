import { motion, useReducedMotion } from "framer-motion";
import { Search, X } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
import { withAlpha } from "@/lib/brand-colors";
import { AntigravityParticles } from "@/components/theme/antigravity-particles";
import { SquiggleUnderline } from "@/components/theme/theme-motifs";
import { ClientLogo } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";
import { fadeInUp } from "@/lib/animations";

interface ClientHeroProps {
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  quickTerms: string[];
}

function HeroSearchBar({
  theme,
  searchQuery,
  onSearchChange,
  quickTerms,
  radiusClass,
}: {
  theme: ClientThemeConfig;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  quickTerms: string[];
  radiusClass: string;
}) {
  return (
    <div className="mx-auto mt-6 w-full max-w-xl space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2"
          style={{ color: theme.inkMuted }}
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar evento por nome ou descrição..."
          className={`w-full h-12 sm:h-13 pl-11 pr-10 ${radiusClass} border text-sm shadow-[0_12px_32px_-20px_rgba(15,17,21,0.22)] focus:outline-none transition-colors`}
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surfaceBg,
            color: theme.ink,
          }}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            aria-label="Limpar busca"
            className="absolute right-3.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg hover:opacity-80 cursor-pointer"
            style={{ color: theme.inkMuted, backgroundColor: theme.surfaceMutedBg }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {quickTerms.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
          <span className="mr-1" style={{ color: theme.inkMuted }}>
            Recentes:
          </span>
          {quickTerms.map((term) => {
            const active = searchQuery.toLowerCase() === term.toLowerCase();
            return (
              <button
                key={term}
                type="button"
                onClick={() => onSearchChange(active ? "" : term)}
                className="h-7 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer max-w-[180px] truncate"
                style={{
                  borderColor: active ? theme.ink : theme.border,
                  backgroundColor: active ? theme.ink : theme.surfaceBg,
                  color: active ? theme.surfaceBg : theme.ink,
                }}
              >
                {term}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ClientHero({
  tenant,
  theme,
  searchQuery,
  onSearchChange,
  quickTerms,
}: ClientHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const motionProps = {
    variants: prefersReducedMotion ? undefined : fadeInUp,
    initial: prefersReducedMotion ? (false as const) : "hidden",
    animate: "visible",
  };

  if (theme.key === "siqui") {
    return (
      <section className="relative w-full overflow-hidden pt-10 sm:pt-16 pb-8 sm:pb-12 px-4 sm:px-6">
        <AntigravityParticles colors={theme.motifPalette} />

        <motion.div {...motionProps} className="relative z-10 mx-auto max-w-2xl text-center">
          <h1
            className="text-[2.25rem] sm:text-5xl md:text-[62px] font-medium tracking-[-0.035em] leading-[1.06]"
            style={{ color: theme.ink }}
          >
            {theme.heroTitlePrefix}{" "}
            <span className="relative inline-block">
              <span className="relative z-10">{theme.heroTitleHighlight}</span>
              <SquiggleUnderline
                thickColor={theme.accent}
                thinColor={theme.primary}
                className="absolute left-0 -bottom-1 sm:-bottom-1.5 w-full h-3 sm:h-4 pointer-events-none"
              />
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base max-w-md mx-auto" style={{ color: theme.inkMuted }}>
            Escolha um evento abaixo e encontre suas fotos com uma selfie.
          </p>

          <HeroSearchBar
            theme={theme}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            quickTerms={quickTerms}
            radiusClass="rounded-2xl"
          />
        </motion.div>
      </section>
    );
  }

  if (theme.key === "anyclub") {
    const [sun, coral, gold, , , pink] = theme.motifPalette;
    return (
      <section className="relative w-full overflow-hidden pt-10 sm:pt-16 pb-8 sm:pb-12 px-4 sm:px-6">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1"
          style={{ background: `linear-gradient(90deg, ${pink} 0%, ${coral} 50%, ${sun} 100%)` }}
        />
        <motion.div {...motionProps} className="mx-auto max-w-2xl text-center flex flex-col items-center">
          <div className="mb-5">
            <ClientLogo slug="anyclub" logoUrl={tenant?.branding.logo_url} name="AnyClub" size={72} />
          </div>

          <h1
            className="text-[2.25rem] sm:text-5xl md:text-[58px] font-medium tracking-[-0.035em] leading-[1.06]"
            style={{ color: theme.ink }}
          >
            Encontre{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage: `linear-gradient(120deg, ${theme.primary} 0%, ${theme.accent} 60%, ${gold} 100%)`,
              }}
            >
              suas fotos
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base max-w-md mx-auto" style={{ color: theme.inkMuted }}>
            {tenant?.tagline || theme.defaultTagline}
          </p>

          <HeroSearchBar
            theme={theme}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            quickTerms={quickTerms}
            radiusClass="rounded-2xl"
          />
        </motion.div>
      </section>
    );
  }

  if (theme.key === "apogee") {
    return (
      <section className="relative w-full overflow-hidden pt-10 sm:pt-16 pb-8 sm:pb-12 px-4 sm:px-6">
        <motion.div {...motionProps} className="mx-auto max-w-2xl text-center flex flex-col items-center">
          <div className="mb-5">
            <ClientLogo slug="apogee" logoUrl={tenant?.branding.logo_url} name="Apogee" size={68} />
          </div>

          <h1
            className="text-[2.25rem] sm:text-5xl md:text-[56px] font-medium tracking-[-0.035em] leading-[1.06]"
            style={{ color: theme.ink }}
          >
            Encontre <span style={{ color: theme.primary }}>suas fotos</span>
          </h1>

          <p
            className="mt-4 text-xs sm:text-sm font-mono uppercase tracking-[0.12em]"
            style={{ color: theme.inkMuted }}
          >
            {tenant?.tagline || theme.defaultTagline}
          </p>

          <HeroSearchBar
            theme={theme}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            quickTerms={quickTerms}
            radiusClass="rounded-xl"
          />
        </motion.div>
      </section>
    );
  }

  return (
    <section
      className="relative w-full overflow-hidden pt-10 sm:pt-16 pb-8 sm:pb-12 px-4 sm:px-6"
      style={{
        backgroundImage: `radial-gradient(${withAlpha(theme.ink, 0.05)} 1px, transparent 1px)`,
        backgroundSize: "24px 24px",
      }}
    >
      <motion.div {...motionProps} className="mx-auto max-w-2xl text-center flex flex-col items-center">
        {tenant && (
          <div className="mb-4">
            <ClientLogo slug={tenant.slug} logoUrl={tenant.branding.logo_url} name={tenant.name} size={68} />
          </div>
        )}
        <h1 className="text-4xl sm:text-5xl font-medium tracking-[-0.03em]" style={{ color: theme.ink }}>
          {tenant?.name || "Eventos"}
        </h1>
        <p className="mt-3 text-sm sm:text-base max-w-md mx-auto" style={{ color: theme.inkMuted }}>
          {tenant?.tagline || theme.defaultTagline}
        </p>
        <HeroSearchBar
          theme={theme}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          quickTerms={quickTerms}
          radiusClass="rounded-2xl"
        />
      </motion.div>
    </section>
  );
}
