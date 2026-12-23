import { motion, useReducedMotion } from "framer-motion";
import { Search, X } from "lucide-react";
import { FaceMatchMark } from "@/themes/brand-marks";
import { fadeInUp } from "@/lib/animations";

interface HubHeroProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  quickTerms: string[];
}

export function HubHero({ searchQuery, onSearchChange, quickTerms }: HubHeroProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      className="relative w-full border-b border-zinc-200/80 bg-white pt-10 sm:pt-14 pb-9 sm:pb-12 px-4 sm:px-6 overflow-hidden"
      style={{
        backgroundImage: "radial-gradient(rgba(15, 17, 21, 0.06) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent"
      />

      <motion.div
        variants={prefersReducedMotion ? undefined : fadeInUp}
        initial={prefersReducedMotion ? false : "hidden"}
        animate="visible"
        className="relative z-10 mx-auto max-w-2xl text-center space-y-5"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 shadow-[0_2px_10px_-4px_rgba(15,17,21,0.1)]">
          <FaceMatchMark size={20} />
          <span className="text-xs font-semibold tracking-[-0.01em] text-[#0F1115]">
            Face Match
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-[-0.035em] leading-[1.06] text-[#0F1115]">
            Encontre suas fotos<span className="text-[#FF4D1C]">.</span>
          </h1>

          <p className="text-sm sm:text-base text-[#5C6470]">
            Encontre suas fotos em segundos.
          </p>
        </div>

        <div className="mx-auto max-w-xl space-y-3 pt-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C6470]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar por evento, corrida, festa ou marca..."
              className="w-full h-12 sm:h-13 pl-11 pr-10 rounded-2xl border border-zinc-200 bg-[#F7F8FA] text-sm text-[#0F1115] placeholder:text-[#5C6470] shadow-[0_12px_32px_-20px_rgba(15,17,21,0.22)] focus:bg-white focus:outline-none focus:border-[#0F1115]/40 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Limpar busca"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-[#5C6470] hover:bg-zinc-200/70 hover:text-[#0F1115] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {quickTerms.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
              <span className="text-[#5C6470] mr-1">Populares:</span>
              {quickTerms.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSearchChange(searchQuery === term ? "" : term)}
                  className={`h-7 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    searchQuery.toLowerCase() === term.toLowerCase()
                      ? "border-[#0F1115] bg-[#0F1115] text-white"
                      : "border-zinc-200 bg-white text-[#0F1115]/80 hover:border-zinc-300 hover:bg-zinc-50"
                  }`}
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </section>
  );
}