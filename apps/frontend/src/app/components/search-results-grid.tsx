import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Download, ExternalLink, ShoppingBag } from "lucide-react";
import { FaceSearchMatch } from "@/lib/types";
import { ImageVariant } from "@/lib/tenant-api";
import { ClientBrandMark } from "@/themes/brand-marks";
import { CLIENT_THEMES } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { springs } from "@/lib/animations";

export type ImageUrlBuilder = (
  fileId: string,
  variant?: ImageVariant,
  download?: boolean
) => string;

interface SearchResultsGridProps {
  matches: FaceSearchMatch[];
  review?: boolean;
  onOpenImage: (match: FaceSearchMatch) => void;
  imageUrlBuilder: ImageUrlBuilder;
  theme?: ClientThemeConfig;
  isPaidEvent?: boolean;
  cartIds?: Set<string>;
  unlockedIds?: Set<string>;
  onToggleCart?: (fileId: string) => void;
}

function MatchPhotoCard({
  match,
  index,
  prefersReducedMotion,
  onOpenImage,
  imageUrlBuilder,
  theme,
  isPaidEvent,
  inCart,
  isUnlocked,
  onToggleCart,
}: {
  match: FaceSearchMatch;
  index: number;
  prefersReducedMotion: boolean | null;
  onOpenImage: (match: FaceSearchMatch) => void;
  imageUrlBuilder: ImageUrlBuilder;
  theme: ClientThemeConfig;
  isPaidEvent: boolean;
  inCart: boolean;
  isUnlocked: boolean;
  onToggleCart?: (fileId: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const thumbUrl = imageUrlBuilder(match.file_id, "thumb", false);
  const downloadUrl = imageUrlBuilder(match.file_id, "full", true);
  const canDownloadDirectly = !isPaidEvent || isUnlocked;

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { y: -3 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
      transition={springs.snappy}
      className="group flex flex-col rounded-2xl border overflow-hidden transition-colors"
      style={{
        borderColor: inCart ? theme.primary : theme.border,
        backgroundColor: theme.canvasBg,
      }}
    >
      <div
        className="relative aspect-4/3 w-full overflow-hidden cursor-pointer"
        style={{ backgroundColor: theme.surfaceMutedBg }}
        onClick={() => onOpenImage(match)}
      >
        {!loaded && !failed && (
          <div className="absolute inset-0 animate-pulse" style={{ backgroundColor: theme.surfaceMutedBg }} />
        )}
        {!failed && (
          <img
            src={thumbUrl}
            alt={match.file_name}
            loading={index < 9 ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={index < 6 ? "high" : "auto"}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-105 ${
              loaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
        {isPaidEvent && isUnlocked && (
          <span className="absolute top-2 left-2 rounded-full bg-[#166534] text-white px-2 py-0.5 text-[10px] font-medium">
            Liberada
          </span>
        )}
      </div>

      <div
        className="flex items-center justify-between px-2.5 py-2 gap-1.5"
        style={{ backgroundColor: theme.surfaceBg }}
      >
        <span
          className={`text-xs font-medium truncate ${theme.isMonoMeta ? "font-mono" : ""}`}
          style={{ color: theme.ink }}
          title={match.file_name}
        >
          {match.file_name}
        </span>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenImage(match)}
            aria-label="Visualizar foto"
            className="inline-flex items-center justify-center h-8 w-8 sm:h-7 sm:w-7 rounded-full transition-colors cursor-pointer hover:opacity-80"
            style={{ color: theme.inkMuted }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          {canDownloadDirectly ? (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center h-8 w-8 sm:h-7 sm:w-7 rounded-full transition-colors hover:opacity-80"
              style={{ color: theme.primary }}
              aria-label="Baixar foto"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onToggleCart?.(match.file_id)}
              aria-label={inCart ? "Remover do carrinho" : "Adicionar ao carrinho"}
              className="inline-flex items-center justify-center h-8 px-2.5 sm:h-7 rounded-full text-[11px] font-medium gap-1 cursor-pointer transition-opacity hover:opacity-85"
              style={{
                backgroundColor: inCart ? theme.primary : theme.surfaceMutedBg,
                color: inCart ? theme.primaryText : theme.ink,
              }}
            >
              {inCart ? <Check className="h-3 w-3" /> : <ShoppingBag className="h-3 w-3" />}
              <span>{inCart ? "No carrinho" : "Comprar"}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function SearchResultsGrid({
  matches,
  review = false,
  onOpenImage,
  imageUrlBuilder,
  theme = CLIENT_THEMES.siqui,
  isPaidEvent = false,
  cartIds,
  unlockedIds,
  onToggleCart,
}: SearchResultsGridProps) {
  const prefersReducedMotion = useReducedMotion();

  if (matches.length === 0) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={springs.snappy}
        className="rounded-2xl border p-8 sm:p-12 text-center"
        style={{ borderColor: theme.border, backgroundColor: theme.canvasBg }}
      >
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border mb-3.5"
          style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
        >
          <ClientBrandMark themeKey={theme.key} size={24} />
        </div>
        <h4 className="text-base font-medium" style={{ color: theme.ink }}>
          Nenhuma foto encontrada
        </h4>
        <p className="mt-1.5 text-xs sm:text-sm max-w-sm mx-auto" style={{ color: theme.inkMuted }}>
          Tente adicionar uma segunda foto (como rosto de lado) ou outra selfie com boa iluminação.
        </p>
      </motion.div>
    );
  }

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b"
        style={{ borderColor: theme.border }}
      >
        <h3 className="text-sm sm:text-base font-medium" style={{ color: theme.ink }}>
          {review ? "Para conferir" : `${matches.length} ${matches.length === 1 ? "foto encontrada" : "fotos encontradas"}`}
        </h3>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        {matches.map((match, index) => (
          <MatchPhotoCard
            key={match.file_id}
            match={match}
            index={index}
            prefersReducedMotion={prefersReducedMotion}
            onOpenImage={onOpenImage}
            imageUrlBuilder={imageUrlBuilder}
            theme={theme}
            isPaidEvent={isPaidEvent}
            inCart={Boolean(cartIds?.has(match.file_id))}
            isUnlocked={Boolean(unlockedIds?.has(match.file_id))}
            onToggleCart={onToggleCart}
          />
        ))}
      </div>
    </div>
  );
}
