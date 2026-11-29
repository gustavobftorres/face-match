import { Sparkles } from "lucide-react";
import { BRAND_COLOR_KEYS, BrandColorKey, isHexColor } from "@/lib/brand-colors";
import { PaletteColors } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";

export const CUSTOM_PALETTE_KEY = "custom";

const FIELD_LABELS: Record<BrandColorKey, { label: string; hint: string }> = {
  background: { label: "Fundo da página", hint: "Cor de fundo do hub e do cabeçalho" },
  surface: { label: "Cartões", hint: "Fundo dos cartões e botões secundários" },
  text: { label: "Texto", hint: "Títulos e textos principais" },
  primary: { label: "Cor principal", hint: "Botões de ação e traço fino do destaque" },
  secondary: { label: "Secundária", hint: "Detalhes e ondas do rodapé" },
  accent: { label: "Destaque", hint: "Traço largo sob “suas fotos”" },
};

interface BrandColorEditorProps {
  theme: ClientThemeConfig;
  palettes: Record<string, PaletteColors>;
  selectedPalette: string;
  draft: Record<BrandColorKey, string>;
  canSuggest: boolean;
  suggesting: boolean;
  onSelectPalette: (key: string) => void;
  onChangeColor: (key: BrandColorKey, value: string) => void;
  onSuggest: () => void;
}

export function BrandColorEditor({
  theme,
  palettes,
  selectedPalette,
  draft,
  canSuggest,
  suggesting,
  onSelectPalette,
  onChangeColor,
  onSuggest,
}: BrandColorEditorProps) {
  const chipStyle = (active: boolean) => ({
    borderColor: active ? theme.ink : theme.border,
    backgroundColor: active ? theme.canvasBg : theme.surfaceBg,
    color: theme.ink,
  });

  return (
    <div className="space-y-5">
      <fieldset className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend className="text-xs font-medium" style={{ color: theme.ink }}>
            Ponto de partida
          </legend>
          <button
            type="button"
            onClick={onSuggest}
            disabled={!canSuggest || suggesting}
            title={canSuggest ? "Gera uma paleta a partir das cores da sua logo" : "Envie uma logo para receber sugestões"}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-xs font-medium cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
            style={{ borderColor: theme.border, color: theme.ink, backgroundColor: theme.surfaceBg }}
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: theme.primary }} />
            <span>{suggesting ? "Analisando logo..." : "Sugerir pela logo"}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {Object.entries(palettes).map(([key, value]) => (
            <label
              key={key}
              className="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer text-xs font-medium"
              style={chipStyle(selectedPalette === key)}
            >
              <input
                type="radio"
                name="palette"
                value={key}
                checked={selectedPalette === key}
                onChange={() => onSelectPalette(key)}
                className="sr-only"
              />
              <span className="flex items-center -space-x-1">
                {[value.background, value.primary, value.accent].map((color, index) => (
                  <span
                    key={`${color}-${index}`}
                    className="h-3.5 w-3.5 rounded-full border border-black/10"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </span>
              <span className="capitalize truncate">{key === theme.key ? `${key} (original)` : key}</span>
            </label>
          ))}
          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium"
            style={chipStyle(selectedPalette === CUSTOM_PALETTE_KEY)}
          >
            <span className="flex items-center -space-x-1">
              {[draft.background, draft.primary, draft.accent].map((color, index) => (
                <span
                  key={`custom-${index}`}
                  className="h-3.5 w-3.5 rounded-full border border-black/10"
                  style={{ backgroundColor: isHexColor(color) ? color : "transparent" }}
                />
              ))}
            </span>
            <span>Personalizada</span>
          </div>
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {BRAND_COLOR_KEYS.map((key) => {
          const value = draft[key];
          const valid = isHexColor(value);
          return (
            <div
              key={key}
              className="flex items-center gap-3 rounded-xl border p-2.5"
              style={{ borderColor: valid ? theme.border : "#B91C1C", backgroundColor: theme.canvasBg }}
            >
              <label
                className="relative h-10 w-10 shrink-0 rounded-lg border border-black/10 overflow-hidden cursor-pointer"
                style={{ backgroundColor: valid ? value : "transparent" }}
              >
                <input
                  type="color"
                  aria-label={FIELD_LABELS[key].label}
                  value={valid ? value.toLowerCase() : "#000000"}
                  onChange={(event) => onChangeColor(key, event.target.value)}
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                />
              </label>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate" style={{ color: theme.ink }}>
                    {FIELD_LABELS[key].label}
                  </span>
                  <input
                    aria-label={`${FIELD_LABELS[key].label} (hex)`}
                    value={value}
                    maxLength={7}
                    spellCheck={false}
                    onChange={(event) => onChangeColor(key, event.target.value)}
                    className="w-[5.5rem] h-7 px-2 rounded-md border text-xs font-mono uppercase"
                    style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                  />
                </div>
                <p className="mt-0.5 text-[11px] truncate" style={{ color: theme.inkMuted }}>
                  {FIELD_LABELS[key].hint}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
