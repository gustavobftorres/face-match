import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { scaleInPop } from "@/lib/animations";
import { withAlpha } from "@/lib/brand-colors";
import { ClientThemeConfig } from "@/themes/types";

interface SelfiePreviewCardProps {
  previewUrl: string;
  file: File;
  isSearching?: boolean;
  onClear: () => void;
  theme: ClientThemeConfig;
}

export function SelfiePreviewCard({
  previewUrl,
  file,
  isSearching,
  onClear,
  theme,
}: SelfiePreviewCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const edge = withAlpha(theme.ink, 0.12);

  return (
    <motion.div
      key="preview"
      variants={prefersReducedMotion ? undefined : scaleInPop}
      initial={prefersReducedMotion ? false : "hidden"}
      animate="visible"
      exit="exit"
      className="relative flex items-center justify-between gap-3 p-3.5 rounded-2xl border shadow-2xs"
      style={{ borderColor: edge, backgroundColor: theme.surfaceBg }}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className="relative h-16 w-16 shrink-0 rounded-2xl overflow-hidden border"
          style={{ borderColor: edge, backgroundColor: theme.surfaceMutedBg }}
        >
          <img
            src={previewUrl}
            alt="Selfie selecionada"
            className="h-full w-full object-cover"
          />
          {isSearching && !prefersReducedMotion && (
            <motion.div
              initial={{ y: "-100%" }}
              animate={{ y: "220%" }}
              transition={{
                repeat: Infinity,
                duration: 1.2,
                ease: "easeInOut",
                repeatType: "reverse",
              }}
              className="absolute inset-x-0 h-5"
              style={{ background: `linear-gradient(to bottom, transparent, ${withAlpha(theme.accent, 0.8)}, transparent)` }}
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="mb-1">
            <Badge variant={isSearching ? "warning" : "success"}>
              {!isSearching && <Check className="h-3 w-3" />}
              <span>{isSearching ? "Buscando..." : "Foto pronta"}</span>
            </Badge>
          </div>
          <p className="text-sm font-medium truncate" style={{ color: theme.ink }}>{file.name}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onClear}
        disabled={isSearching}
        aria-label="Remover foto"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--clear-ink)] hover:text-[var(--clear-ink-hover)] hover:bg-[var(--clear-hover)] transition-colors disabled:opacity-40 cursor-pointer"
        style={
          {
            "--clear-ink": theme.inkMuted,
            "--clear-ink-hover": theme.ink,
            "--clear-hover": theme.surfaceMutedBg,
          } as CSSProperties
        }
      >
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  );
}
