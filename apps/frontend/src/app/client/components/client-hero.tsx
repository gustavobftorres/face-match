import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, Camera, Upload } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
import { AntigravityParticles } from "@/components/theme/antigravity-particles";
import { SquiggleUnderline } from "@/components/theme/theme-motifs";
import { ClientBrandMark } from "@/themes/brand-marks";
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

export function ClientHero({
  tenant,
  theme,
  hasEvents,
  onQuickUpload,
  onQuickCamera,
  onJumpToStudio,
}: ClientHeroProps) {
  const prefersReducedMotion = useReducedMotion();

  if (theme.key === "siqui") {
    return (
      <section className="relative w-full overflow-hidden py-12 sm:py-20 md:py-24 px-4 sm:px-6">
        <AntigravityParticles />

        <motion.div
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          className="relative z-10 mx-auto max-w-2xl text-center"
        >
          <h1 className="text-[2.25rem] sm:text-5xl md:text-[62px] font-medium tracking-[-0.035em] leading-[1.06] text-[#211E1D]">
            {theme.heroTitlePrefix}{" "}
            <span className="relative inline-block">
              <span className="relative z-10">{theme.heroTitleHighlight}</span>
              <SquiggleUnderline className="absolute left-0 -bottom-1 sm:-bottom-1.5 w-full h-3 sm:h-4 pointer-events-none" />
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base text-[#6E675F] max-w-md mx-auto">
            {tenant?.tagline || theme.defaultTagline} · Selecione um evento e envie uma selfie.
          </p>

          {hasEvents && (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onQuickUpload}
                className="inline-flex items-center gap-2 h-12 px-6 rounded-full bg-[#211E1D] text-[#FCF9F2] text-sm font-medium hover:bg-[#383331] transition-colors cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>Enviar selfie</span>
              </button>

              <button
                type="button"
                onClick={onQuickCamera}
                className="sm:hidden inline-flex items-center gap-2 h-12 px-5 rounded-full border border-[#211E1D]/15 bg-white text-[#211E1D] text-sm font-medium cursor-pointer"
              >
                <Camera className="h-4 w-4 text-[#E6511A]" />
                <span>Tirar selfie</span>
              </button>

              <button
                type="button"
                onClick={onJumpToStudio}
                className="hidden sm:inline-flex items-center gap-2 h-12 px-6 rounded-full border border-[#211E1D]/15 bg-white text-[#211E1D] text-sm font-medium hover:bg-[#F4EFE3] transition-colors cursor-pointer"
              >
                <span>Ver eventos</span>
                <ArrowDown className="h-4 w-4 text-[#6E675F]" />
              </button>
            </div>
          )}
        </motion.div>
      </section>
    );
  }

  if (theme.key === "anyclub") {
    return (
      <section className="relative w-full overflow-hidden pt-12 sm:pt-16 pb-10 sm:pb-14 px-4 sm:px-6">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
          style={{
            background: "linear-gradient(90deg, #FF3B8B 0%, #FF6F4A 50%, #FFD23F 100%)",
          }}
        />
        <motion.div
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
        >
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-white border border-[#1C1917]/10 px-3.5 py-1.5 mb-5">
              <ClientBrandMark themeKey="anyclub" size={18} />
              <span className="text-xs font-semibold tracking-wide text-[#C61F61] uppercase">
                {tenant?.tagline || theme.defaultTagline}
              </span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-semibold tracking-[-0.035em] leading-[1.04] text-[#1C1917]">
              {theme.heroTitlePrefix}{" "}
              <span
                className="bg-clip-text text-transparent"
                style={{
                  backgroundImage: "linear-gradient(120deg, #C61F61 0%, #FF6F4A 60%, #E59A00 100%)",
                }}
              >
                {theme.heroTitleHighlight}
              </span>
            </h1>

            <p className="mt-4 text-base text-[#665E57] max-w-xl leading-relaxed">
              Escolha o encontro do AnyClub, envie sua selfie e encontre todas as suas fotos na hora, sem login.
            </p>

            {hasEvents && (
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onQuickUpload}
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-full bg-[#C61F61] text-white text-sm font-medium hover:bg-[#A61850] transition-colors cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  <span>Enviar selfie</span>
                </button>
                <button
                  type="button"
                  onClick={onJumpToStudio}
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-full border border-[#1C1917]/14 bg-white text-[#1C1917] text-sm font-medium hover:bg-[#F3EAE0] transition-colors cursor-pointer"
                >
                  <span>Explorar eventos</span>
                  <ArrowDown className="h-4 w-4 text-[#665E57]" />
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </section>
    );
  }

  if (theme.key === "apogee") {
    return (
      <section className="relative w-full overflow-hidden pt-12 sm:pt-16 pb-10 sm:pb-14 px-4 sm:px-6">
        <motion.div
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          className="mx-auto max-w-6xl"
        >
          <div className="inline-flex items-center gap-2.5 rounded-lg border border-[#0B1020]/14 bg-white px-3 py-1.5 mb-5">
            <ClientBrandMark themeKey="apogee" size={18} />
            <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-[#0B1020] uppercase">
              {tenant?.tagline || theme.defaultTagline}
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.04] text-[#0B1020] max-w-3xl">
            {theme.heroTitlePrefix}{" "}
            <span className="text-[#0047D1]">{theme.heroTitleHighlight}</span>
          </h1>

          <p className="mt-4 text-base text-[#4B5568] max-w-xl leading-relaxed">
            Selecione o workshop ou encontro da comunidade e faça busca facial direta por selfie.
          </p>

          {hasEvents && (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onQuickUpload}
                className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0047D1] text-white text-sm font-medium hover:bg-[#0038A8] transition-colors cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>Enviar selfie</span>
              </button>
              <button
                type="button"
                onClick={onJumpToStudio}
                className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-[#0B1020]/16 bg-white text-[#0B1020] text-sm font-medium hover:bg-[#EAE5DA] transition-colors cursor-pointer"
              >
                <span>Ver eventos</span>
                <ArrowDown className="h-4 w-4 text-[#4B5568]" />
              </button>
            </div>
          )}
        </motion.div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-10">
      <h1 className="text-4xl sm:text-5xl font-semibold tracking-[-0.03em]" style={{ color: theme.ink }}>
        {tenant?.name || "Eventos"}
      </h1>
      <p className="mt-3 text-base max-w-xl" style={{ color: theme.inkMuted }}>
        {tenant?.tagline || theme.defaultTagline}
      </p>
    </section>
  );
}
