import { FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AdminBranding,
  ApiError,
  deleteAdminLogo,
  getAdminPaletteSuggestion,
  PaletteColors,
  TenantCategory,
  updateAdminBranding,
  uploadAdminLogo,
} from "@/lib/tenant-api";
import {
  BRAND_COLOR_KEYS,
  BrandColorKey,
  BrandColors,
  brandContrastIssues,
  isCompleteBrandColors,
} from "@/lib/brand-colors";
import { resolveClientTheme } from "@/themes/registry";
import { ClientThemeConfig } from "@/themes/types";
import { BrandColorEditor, CUSTOM_PALETTE_KEY } from "./brand-color-editor";
import { BrandPreview } from "./brand-preview";

const CATEGORY_OPTIONS: { value: TenantCategory; label: string }[] = [
  { value: "festas", label: "Festas & Eventos" },
  { value: "esportes", label: "Esportes & Corridas" },
  { value: "comunidades", label: "Comunidades & Encontros" },
  { value: "corporativo", label: "Corporativo & Conferências" },
];

interface BrandingSettingsCardProps {
  branding: AdminBranding;
  theme: ClientThemeConfig;
  onUpdated: (next: AdminBranding) => void;
  onExpired: () => void;
}

type ColorDraft = Record<BrandColorKey, string>;

function toDraft(colors: Partial<PaletteColors> | Record<string, string> | undefined): ColorDraft {
  return Object.fromEntries(BRAND_COLOR_KEYS.map((key) => [key, (colors?.[key] || "").toLowerCase()])) as ColorDraft;
}

function initialSelection(branding: AdminBranding, theme: ClientThemeConfig): { palette: string; draft: ColorDraft } {
  if (branding.palette && branding.palette !== CUSTOM_PALETTE_KEY && branding.palettes[branding.palette]) {
    return { palette: branding.palette, draft: toDraft(branding.palettes[branding.palette]) };
  }
  if (isCompleteBrandColors(branding.colors)) {
    return { palette: CUSTOM_PALETTE_KEY, draft: toDraft(branding.colors) };
  }
  const fallback = branding.palettes[theme.key] || Object.values(branding.palettes)[0];
  return { palette: branding.palettes[theme.key] ? theme.key : Object.keys(branding.palettes)[0], draft: toDraft(fallback) };
}

export function BrandingSettingsCard({ branding, theme, onUpdated, onExpired }: BrandingSettingsCardProps) {
  const [initial] = useState(() => initialSelection(branding, theme));
  const [palette, setPalette] = useState(initial.palette);
  const [draft, setDraft] = useState<ColorDraft>(initial.draft);
  const [tagline, setTagline] = useState(branding.tagline || "");
  const [instagramUrl, setInstagramUrl] = useState(branding.instagram_url || "");
  const [category, setCategory] = useState<TenantCategory>(branding.category || "comunidades");
  const [listedOnHub, setListedOnHub] = useState(branding.listed_on_hub ?? true);
  const [busy, setBusy] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  const validColors: BrandColors | null = isCompleteBrandColors(draft) ? draft : null;
  const issues = validColors ? brandContrastIssues(validColors) : ["Use cores no formato #RRGGBB."];
  const themeKey = branding.theme_key || theme.key;

  const preview = useMemo(
    () =>
      validColors
        ? resolveClientTheme({
            theme_key: themeKey,
            slug: theme.key,
            tagline: null,
            branding: { logo_url: null, colors: validColors, theme_version: 1, palette },
          })
        : theme,
    [validColors, themeKey, theme, palette]
  );

  const handleError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      onExpired();
    }
    toast.error(error instanceof Error ? error.message : "Erro ao salvar identidade visual.");
  };

  const selectPalette = (key: string) => {
    setPalette(key);
    setDraft(toDraft(branding.palettes[key]));
  };

  const changeColor = (key: BrandColorKey, value: string) => {
    setPalette(CUSTOM_PALETTE_KEY);
    setDraft((current) => ({ ...current, [key]: value.trim().toLowerCase() }));
  };

  const applySuggestion = async (silent = false) => {
    setSuggesting(true);
    try {
      const { colors } = await getAdminPaletteSuggestion();
      setPalette(CUSTOM_PALETTE_KEY);
      setDraft(toDraft(colors));
      toast.success(
        silent
          ? "Sugerimos uma paleta a partir da nova logo. Revise e salve."
          : "Paleta sugerida a partir da logo. Ajuste o que quiser e salve."
      );
    } catch (error) {
      if (!silent) handleError(error);
    } finally {
      setSuggesting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validColors || issues.length > 0) {
      toast.error(issues[0] || "Revise as cores antes de salvar.");
      return;
    }
    setBusy(true);
    try {
      const colorChoice = palette === CUSTOM_PALETTE_KEY ? { colors: validColors } : { palette };
      const next = await updateAdminBranding({
        ...colorChoice,
        tagline: tagline.trim() || null,
        instagram_url: instagramUrl.trim() || null,
        category,
        listed_on_hub: listedOnHub,
      });
      onUpdated(next);
      toast.success("Identidade visual atualizada.");
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadLogo = async (file: File) => {
    setBusy(true);
    try {
      const next = await uploadAdminLogo(file);
      onUpdated(next);
      toast.success("Logo atualizado.");
      void applySuggestion(true);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveLogo = async () => {
    setBusy(true);
    try {
      const next = await deleteAdminLogo();
      onUpdated(next);
      toast.success("Logo removido.");
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="rounded-2xl border p-5 sm:p-6 space-y-6"
      style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
    >
      <div className="space-y-3">
        <h3 className="text-sm font-semibold" style={{ color: theme.ink }}>
          Logo do cliente
        </h3>
        <p className="text-xs" style={{ color: theme.inkMuted }}>
          PNG, JPEG ou WebP de até 1 MB. Ao enviar, sugerimos uma paleta com as cores da sua logo.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {branding.logo_url && (
            <img
              src={branding.logo_url}
              alt="Logo atual"
              className="h-12 w-12 rounded-xl object-contain border bg-white p-1"
              style={{ borderColor: theme.border }}
            />
          )}
          <input
            type="file"
            aria-label="Enviar logo"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void handleUploadLogo(file);
            }}
            className="text-xs"
          />
          {branding.logo_url && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemoveLogo()}
              className="text-xs font-medium text-[#B91C1C] underline cursor-pointer"
            >
              Remover logo
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="pt-5 border-t space-y-6"
        style={{ borderColor: theme.border }}
      >
        <div>
          <h3 className="text-sm font-semibold" style={{ color: theme.ink }}>
            Cores da página
          </h3>
          <p className="mt-1 text-xs" style={{ color: theme.inkMuted }}>
            Escolha uma paleta pronta, gere uma a partir da logo ou ajuste cada cor manualmente.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-6 items-start">
          <BrandColorEditor
            theme={theme}
            palettes={branding.palettes}
            selectedPalette={palette}
            draft={draft}
            canSuggest={!!branding.logo_url}
            suggesting={suggesting}
            onSelectPalette={selectPalette}
            onChangeColor={changeColor}
            onSuggest={() => void applySuggestion()}
          />
          <div className="space-y-3 xl:sticky xl:top-20">
            <BrandPreview preview={preview} frameBorder={theme.border} />
            {issues.length > 0 && (
              <ul role="alert" className="space-y-1 rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="brand-tagline" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Frase de destaque (tagline)
            </label>
            <input
              id="brand-tagline"
              maxLength={240}
              value={tagline}
              onChange={(event) => setTagline(event.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="brand-instagram" className="block text-xs font-medium" style={{ color: theme.ink }}>
              URL do Instagram
            </label>
            <input
              id="brand-instagram"
              type="url"
              maxLength={255}
              value={instagramUrl}
              onChange={(event) => setInstagramUrl(event.target.value)}
              placeholder="https://www.instagram.com/..."
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="brand-category" className="block text-xs font-medium" style={{ color: theme.ink }}>
              Categoria no Hub
            </label>
            <select
              id="brand-category"
              value={category}
              onChange={(event) => setCategory(event.target.value as TenantCategory)}
              className="w-full h-11 px-3.5 rounded-xl border text-sm"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <label
              className="flex items-center gap-2.5 w-full min-h-11 px-3.5 py-2 rounded-xl border text-xs cursor-pointer"
              style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
            >
              <input
                type="checkbox"
                checked={listedOnHub}
                onChange={(event) => setListedOnHub(event.target.checked)}
                className="h-4 w-4 rounded"
                style={{ accentColor: theme.primary }}
              />
              <span>Listar minha marca na vitrine pública do Hub Face Match</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || issues.length > 0}
          className={`h-10 px-5 text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${theme.buttonRadiusClass}`}
          style={{ backgroundColor: theme.primary, color: theme.primaryText }}
        >
          Salvar identidade visual
        </button>
      </form>
    </div>
  );
}
