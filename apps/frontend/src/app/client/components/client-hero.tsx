import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, Camera, Upload } from "lucide-react";
import { Tenant } from "@/lib/tenant-api";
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
            Selecione um evento e envie uma selfie.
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
      <section className="relative w-full overflow-hidden py-12 sm:py-20 px-4 sm:px-6">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1"
          style={{
            background: "linear-gradient(90deg, #FF3B8B 0%, #FF6F4A 50%, #FFD23F 100%)",
          }}
        />
        <motion.div
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          className="mx-auto max-w-2xl text-center flex flex-col items-center"
        >
          <div className="mb-5">
            <ClientLogo slug="anyclub" logoUrl={tenant?.branding.logo_url} name="AnyClub" size={72} />
          </div>

          <h1 className="text-[2.25rem] sm:text-5xl md:text-[58px] font-medium tracking-[-0.035em] leading-[1.06] text-[#1C1917]">
            Encontre{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage: "linear-gradient(120deg, #C61F61 0%, #FF6F4A 60%, #E59A00 100%)",
              }}
            >
              suas fotos
            </span>
          </h1>

          <p className="mt-4 text-sm sm:text-base text-[#665E57] max-w-md mx-auto">
            {tenant?.tagline || theme.defaultTagline}
          </p>

          {hasEvents && (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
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
                <span>Ver eventos</span>
                <ArrowDown className="h-4 w-4 text-[#665E57]" />
              </button>
            </div>
          )}
        </motion.div>
      </section>
    );
  }

  if (theme.key === "apogee") {
    return (
      <section className="relative w-full overflow-hidden py-12 sm:py-20 px-4 sm:px-6">
        <motion.div
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          className="mx-auto max-w-2xl text-center flex flex-col items-center"
        >
          <div className="mb-5">
            <ClientLogo slug="apogee" logoUrl={tenant?.branding.logo_url} name="Apogee" size={68} />
          </div>

          <h1 className="text-[2.25rem] sm:text-5xl md:text-[56px] font-medium tracking-[-0.035em] leading-[1.06] text-[#0B1020]">
            Encontre <span className="text-[#0047D1]">suas fotos</span>
          </h1>

          <p className="mt-4 text-xs sm:text-sm font-mono uppercase tracking-[0.12em] text-[#4B5568]">
            {tenant?.tagline || theme.defaultTagline}
          </p>

          {hasEvents && (
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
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
