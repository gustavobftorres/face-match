import { motion, useReducedMotion } from "framer-motion";
import { Search, X } from "lucide-react";
import { fadeInUp } from "@/lib/animations";

interface HubHeroProps {
  query: string;
  onQueryChange: (value: string) => void;
}

export function HubHero({ query, onQueryChange }: HubHeroProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 sm:pt-16 pb-10 sm:pb-12">
      <motion.div
        variants={prefersReducedMotion ? undefined : fadeInUp}
        initial={prefersReducedMotion ? false : "hidden"}
        animate="visible"
        className="max-w-2xl"
      >
        <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.05] text-[#0F1115]">
          Escolha o espaço e encontre suas fotos em segundos.
        </h1>

        <p className="mt-4 text-base sm:text-lg text-[#5A6070] leading-relaxed max-w-xl">
          Cada marca tem seu hub próprio de eventos com busca por selfie, sem precisar criar conta.
        </p>

        <div className="mt-7 relative max-w-md">
          <label htmlFor="hub-search" className="sr-only">
            Filtrar clientes ou eventos
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A6070]" />
          <input
            id="hub-search"
            type="text"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Buscar cliente ou evento..."
            className="w-full h-12 pl-11 pr-10 rounded-xl border border-[#0F1115]/12 bg-white text-sm text-[#0F1115] placeholder:text-[#788091] focus:outline-none focus:border-[#0D9488] focus:ring-2 focus:ring-[#0D9488]/15 transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Limpar busca"
              className="absolute right-3 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg inline-flex items-center justify-center text-[#5A6070] hover:text-[#0F1115] hover:bg-[#F1F3F6] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </motion.div>
    </section>
  );
}
