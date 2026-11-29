import { Upload } from "lucide-react";
import { SquiggleUnderline } from "@/components/theme/theme-motifs";
import { withAlpha } from "@/lib/brand-colors";
import { ClientThemeConfig } from "@/themes/types";

interface BrandPreviewProps {
  preview: ClientThemeConfig;
  frameBorder: string;
}

export function BrandPreview({ preview, frameBorder }: BrandPreviewProps) {
  return (
    <div className="rounded-2xl border overflow-hidden" style={{ borderColor: frameBorder }}>
      <div
        className="flex items-center justify-between px-4 h-9 border-b text-[11px] font-medium uppercase tracking-wider"
        style={{ backgroundColor: preview.canvasBg, borderColor: preview.border, color: preview.inkMuted }}
      >
        <span>Pré-visualização</span>
        <span className="flex items-center gap-1">
          {preview.motifPalette.slice(0, 5).map((color, index) => (
            <span key={`${color}-${index}`} className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
          ))}
        </span>
      </div>
      <div className="px-5 py-8 text-center" style={{ backgroundColor: preview.canvasBg }}>
        <p className="text-2xl sm:text-3xl font-medium tracking-[-0.03em]" style={{ color: preview.ink }}>
          {preview.heroTitlePrefix}{" "}
          <span className="relative inline-block">
            <span className="relative z-10">{preview.heroTitleHighlight}</span>
            <SquiggleUnderline
              thickColor={preview.accent}
              thinColor={preview.primary}
              className="absolute left-0 -bottom-1 w-full h-2.5 pointer-events-none"
            />
          </span>
        </p>
        <p className="mt-3 text-xs" style={{ color: preview.inkMuted }}>
          Selecione um evento e envie uma selfie.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium ${preview.buttonRadiusClass}`}
            style={{ backgroundColor: preview.primary, color: preview.primaryText }}
          >
            <Upload className="h-3.5 w-3.5" />
            Buscar fotos
          </span>
          <span
            className={`inline-flex items-center h-9 px-4 text-xs font-medium border ${preview.buttonRadiusClass}`}
            style={{ borderColor: withAlpha(preview.ink, 0.15), backgroundColor: preview.surfaceBg, color: preview.ink }}
          >
            Ver eventos
          </span>
        </div>
        <div
          className="mx-auto mt-6 max-w-xs rounded-xl border p-3 text-left"
          style={{ backgroundColor: preview.surfaceBg, borderColor: preview.border }}
        >
          <p className="text-xs font-medium" style={{ color: preview.ink }}>
            Cartão de evento
          </p>
          <p className="mt-0.5 text-[11px]" style={{ color: preview.inkMuted }}>
            792 fotos · pronto para busca
          </p>
          <div className="mt-2 h-1.5 rounded-full" style={{ backgroundColor: preview.accentSoft }}>
            <div className="h-full w-2/3 rounded-full" style={{ backgroundColor: preview.primary }} />
          </div>
        </div>
      </div>
    </div>
  );
}
