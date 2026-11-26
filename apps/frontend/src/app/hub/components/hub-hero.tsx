import { motion, useReducedMotion } from "framer-motion";
import { AntigravityParticles } from "@/components/theme/antigravity-particles";
import { SquiggleUnderline } from "@/components/theme/theme-motifs";
import { fadeInUp } from "@/lib/animations";

export function HubHero() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="relative w-full overflow-hidden pt-12 sm:pt-20 pb-10 sm:pb-14 px-4 sm:px-6">
      <AntigravityParticles />

      <motion.div
        variants={prefersReducedMotion ? undefined : fadeInUp}
        initial={prefersReducedMotion ? false : "hidden"}
        animate="visible"
        className="relative z-10 mx-auto max-w-2xl text-center"
      >
        <h1 className="text-[2.25rem] sm:text-5xl md:text-[60px] font-medium tracking-[-0.035em] leading-[1.06] text-[#211E1D]">
          Encontre{" "}
          <span className="relative inline-block">
            <span className="relative z-10">suas fotos</span>
            <SquiggleUnderline className="absolute left-0 -bottom-1 sm:-bottom-1.5 w-full h-3 sm:h-4 pointer-events-none" />
          </span>
        </h1>

        <p className="mt-4 text-sm sm:text-base text-[#6E675F] max-w-md mx-auto">
          Escolha a marca ou o evento e busque com uma selfie.
        </p>
      </motion.div>
    </section>
  );
}
