import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, Camera, Upload } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
import { mixColors, withAlpha } from "@/lib/brand-colors";
import { AntigravityParticles } from "@/components/theme/antigravity-particles";
import { SquiggleUnderline } from "@/components/theme/theme-motifs";
import { ClientLogo } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";
import { fadeInUp } from "@/lib/animations";

interface ClientHeroProps {
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  hasEvents: boolean;
  onQuickUpload: () => void;
  onQuickCamera: () => void;
  onJumpToStudio: () => void;
}

interface HeroActionsProps {
  theme: ClientThemeConfig;
  ctaBg: string;
  ctaText: string;
  ctaHover: string;
  sizeClass: string;
  radiusClass: string;
  outlineAlpha: number;
  showCamera: boolean;
  onQuickUpload: () => void;
  onQuickCamera: () => void;
  onJumpToStudio: () => void;
}

function HeroActions({
  theme,
  ctaBg,
  ctaText,
  ctaHover,
  sizeClass,
  radiusClass,
  outlineAlpha,
  showCamera,
  onQuickUpload,
  onQuickCamera,
  onJumpToStudio,
}: HeroActionsProps) {
  const ctaStyle = { "--cta-bg": ctaBg, "--cta-hover": ctaHover, color: ctaText } as CSSProperties;
  const outlineStyle = {
    "--outline-bg": theme.surfaceBg,
    "--outline-hover": theme.surfaceMutedBg,
    borderColor: withAlpha(theme.ink, outlineAlpha),
    color: theme.ink,
  } as CSSProperties;

  return (
    <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
      <button
        type="button"
        onClick={onQuickUpload}
        className={`inline-flex items-center gap-2 ${sizeClass} ${radiusClass} bg-[var(--cta-bg)] hover:bg-[var(--cta-hover)] text-sm font-medium transition-colors cursor-pointer`}
        style={ctaStyle}
      >
        <Upload className="h-4 w-4" />
        <span>Enviar selfie</span>
      </button>

      {showCamera && (
        <button
          type="button"
          onClick={onQuickCamera}
          className={`sm:hidden inline-flex items-center gap-2 h-12 px-5 ${radiusClass} border bg-[var(--outline-bg)] text-sm font-medium cursor-pointer`}
          style={outlineStyle}
        >
          <Camera className="h-4 w-4" style={{ color: theme.primary }} />
          <span>Tirar selfie</span>
        </button>
      )}

      <button
        type="button"
        onClick={onJumpToStudio}
        className={`${showCamera ? "hidden sm:inline-flex" : "inline-flex"} items-center gap-2 ${sizeClass} ${radiusClass} border bg-[var(--outline-bg)] hover:bg-[var(--outline-hover)] text-sm font-medium transition-colors cursor-pointer`}
        style={outlineStyle}
      >
        <span>Ver eventos</span>
        <ArrowDown className="h-4 w-4" style={{ color: theme.inkMuted }} />
      </button>
    </div>
  );
}

export function ClientHero({
  tenant,
  theme,
  hasEvents,
  onQuickUpload,
  onQuickCamera,
  onJumpToStudio,
}: ClientHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const motionProps = {
    variants: prefersReducedMotion ? undefined : fadeInUp,
    initial: prefersReducedMotion ? (false as const) : "hidden",
    animate: "visible",
  };
  const actions = { theme, onQuickUpload, onQuickCamera, onJumpToStudio };

  if (theme.key === "siqui") {
    return (
      <section className="relative w-full overflow-hidden py-12 sm:py-20 md:py-24 px-4 sm:px-6">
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
            Selecione um evento e envie uma selfie.
          </p>

          {hasEvents && (
            <HeroActions
              {...actions}
              ctaBg={theme.ink}
              ctaText={theme.canvasBg}
              ctaHover={mixColors(theme.ink, theme.canvasBg, 0.1)}
              sizeClass="h-12 px-6"
              radiusClass="rounded-full"
              outlineAlpha={0.15}
              showCamera
            />
          )}
        </motion.div>
      </section>
    );
  }

  if (theme.key === "anyclub") {
    const [sun, coral, gold, , , pink] = theme.motifPalette;
    return (
      <section className="relative w-full overflow-hidden py-12 sm:py-20 px-4 sm:px-6">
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

          {hasEvents && (
            <HeroActions
              {...actions}
              ctaBg={theme.primary}
              ctaText={theme.primaryText}
              ctaHover={theme.primaryHover}
              sizeClass="h-12 px-6"
              radiusClass="rounded-full"
              outlineAlpha={0.14}
              showCamera={false}
            />
          )}
        </motion.div>
      </section>
    );
  }

  if (theme.key === "apogee") {
    return (
      <section className="relative w-full overflow-hidden py-12 sm:py-20 px-4 sm:px-6">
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

          {hasEvents && (
            <HeroActions
              {...actions}
              ctaBg={theme.primary}
              ctaText={theme.primaryText}
              ctaHover={theme.primaryHover}
              sizeClass="h-11 px-5"
              radiusClass="rounded-xl"
              outlineAlpha={0.16}
              showCamera={false}
            />
          )}
        </motion.div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-4 sm:px-6 py-14 text-center">
      <h1 className="text-4xl sm:text-5xl font-medium tracking-[-0.03em]" style={{ color: theme.ink }}>
        {tenant?.name || "Eventos"}
      </h1>
      <p className="mt-3 text-base" style={{ color: theme.inkMuted }}>
        {tenant?.tagline || theme.defaultTagline}
      </p>
    </section>
  );
}
