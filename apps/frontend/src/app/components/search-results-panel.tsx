import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FaceSearchMatch, SearchResponse } from "@/lib/types";
import { fadeInUp, springs } from "@/lib/animations";
import { ClientBrandMark } from "@/themes/brand-marks";
import { CLIENT_THEMES } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { ImageUrlBuilder, SearchResultsGrid } from "./search-results-grid";

interface SearchResultsPanelProps {
  isSearching: boolean;
  searchResponse: SearchResponse | null;
  onOpenImage: (match: FaceSearchMatch) => void;
  onShareImage?: (match: FaceSearchMatch) => void;
  imageUrlBuilder: ImageUrlBuilder;
  theme?: ClientThemeConfig;
  isPaidEvent?: boolean;
  cartIds?: Set<string>;
  unlockedIds?: Set<string>;
  onToggleCart?: (fileId: string) => void;
}

export function SearchResultsPanel({
  isSearching,
  searchResponse,
  onOpenImage,
  onShareImage,
  imageUrlBuilder,
  theme = CLIENT_THEMES.siqui,
  isPaidEvent = false,
  cartIds,
  unlockedIds,
  onToggleCart,
}: SearchResultsPanelProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence mode="wait">
      {isSearching ? (
        <motion.div
          key="searching-state"
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          exit={{ opacity: 0, transition: { duration: 0 } }}
          className="space-y-4"
        >
          <div
            className="flex items-center justify-between border-b pb-3"
            style={{ borderColor: theme.border }}
          >
            <p className="text-sm font-medium" style={{ color: theme.ink }}>
              Buscando suas fotos...
            </p>
            <span
              className="h-2.5 w-2.5 rounded-full animate-ping"
              style={{ backgroundColor: theme.primary }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div
                key={item}
                className="aspect-4/3 rounded-2xl animate-pulse"
                style={{ backgroundColor: theme.surfaceMutedBg }}
              />
            ))}
          </div>
        </motion.div>
      ) : searchResponse ? (
        <motion.div
          key="results-state"
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          exit={{ opacity: 0, transition: { duration: 0 } }}
        >
          <GroupedResults
            response={searchResponse}
            onOpenImage={onOpenImage}
            onShareImage={onShareImage}
            imageUrlBuilder={imageUrlBuilder}
            theme={theme}
            isPaidEvent={isPaidEvent}
            cartIds={cartIds}
            unlockedIds={unlockedIds}
            onToggleCart={onToggleCart}
          />
        </motion.div>
      ) : (
        <motion.div
          key="idle-state"
          variants={prefersReducedMotion ? undefined : fadeInUp}
          initial={prefersReducedMotion ? false : "hidden"}
          animate="visible"
          exit={{ opacity: 0, transition: { duration: 0 } }}
          transition={springs.snappy}
          className="flex flex-col items-center justify-center min-h-[240px] py-8 text-center"
        >
          <div
            className="flex h-12 w-12 items-center justify-center rounded-full border mb-4"
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
          >
            <ClientBrandMark themeKey={theme.key} size={24} />
          </div>
          <p className="text-sm" style={{ color: theme.inkMuted }}>
            As fotos encontradas aparecerão aqui.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function GroupedResults({
  response,
  theme,
  ...gridProps
}: Pick<
  SearchResultsPanelProps,
  "onOpenImage" | "onShareImage" | "imageUrlBuilder" | "isPaidEvent" | "cartIds" | "unlockedIds" | "onToggleCart"
> & {
  response: SearchResponse;
  theme: ClientThemeConfig;
}) {
  const [expanded, setExpanded] = useState(false);
  const count = response.review.length;
  return (
    <div className="space-y-5">
      {(response.matches.length > 0 || count === 0) && (
        <SearchResultsGrid matches={response.matches} theme={theme} {...gridProps} />
      )}
      {count > 0 && (
        <section className="space-y-3">
          <p className="text-sm" style={{ color: theme.inkMuted }}>
            {response.matches.length === 0
              ? "Encontramos apenas fotos com menor semelhança. Confira ou tente outra selfie."
              : "Faltou alguma foto? Confira também as de menor semelhança."}
          </p>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className={`border px-4 py-2 text-sm font-medium cursor-pointer ${theme.buttonRadiusClass}`}
            style={{ borderColor: theme.border, color: theme.ink, backgroundColor: theme.canvasBg }}
          >
            {expanded ? "Ocultar" : "Ver"} {count} {count === 1 ? "possível foto" : "possíveis fotos"}
          </button>
          {expanded && <SearchResultsGrid matches={response.review} review theme={theme} {...gridProps} />}
        </section>
      )}
    </div>
  );
}
