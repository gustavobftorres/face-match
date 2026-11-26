import { FormEvent, useState } from "react";
import { toast } from "sonner";
import {
  AdminBranding,
  ApiError,
  deleteAdminLogo,
  updateAdminBranding,
  uploadAdminLogo,
} from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";

interface BrandingSettingsCardProps {
  branding: AdminBranding;
  theme: ClientThemeConfig;
  onUpdated: (next: AdminBranding) => void;
  onExpired: () => void;
}

export function BrandingSettingsCard({
  branding,
  theme,
  onUpdated,
  onExpired,
}: BrandingSettingsCardProps) {
  const [palette, setPalette] = useState(branding.palette || "");
  const [tagline, setTagline] = useState(branding.tagline || "");
  const [instagramUrl, setInstagramUrl] = useState(branding.instagram_url || "");
  const [busy, setBusy] = useState(false);

  const handleError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      onExpired();
    }
    toast.error(error instanceof Error ? error.message : "Erro ao salvar identidade visual.");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const next = await updateAdminBranding({
        palette: palette || undefined,
        tagline: tagline.trim() || null,
        instagram_url: instagramUrl.trim() || null,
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
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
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
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-medium" style={{ color: theme.ink }}>
            Paleta de cores
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Object.entries(branding.palettes).map(([key, value]) => {
              const active = palette === key;
              return (
                <label
                  key={key}
                  className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 cursor-pointer text-xs font-medium"
                  style={{
                    borderColor: active ? theme.ink : theme.border,
                    backgroundColor: active ? theme.canvasBg : theme.surfaceBg,
                    color: theme.ink,
                  }}
                >
                  <input
                    type="radio"
                    name="palette"
                    value={key}
                    checked={active}
                    onChange={() => setPalette(key)}
                    className="sr-only"
                  />
                  <span className="flex items-center gap-1">
                    {[value.primary, value.secondary, value.accent].map((color) => (
                      <span
                        key={color}
                        className="h-3.5 w-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  <span className="capitalize">{key}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <button
          type="submit"
          disabled={busy}
          className={`h-10 px-5 text-sm font-medium cursor-pointer disabled:opacity-50 ${theme.buttonRadiusClass}`}
          style={{ backgroundColor: theme.primary, color: theme.primaryText }}
        >
          Salvar identidade visual
        </button>
      </form>

      <div className="pt-5 border-t space-y-3" style={{ borderColor: theme.border }}>
        <h3 className="text-sm font-semibold" style={{ color: theme.ink }}>
          Logo do cliente
        </h3>
        <p className="text-xs" style={{ color: theme.inkMuted }}>
          PNG, JPEG ou WebP de até 1 MB. O arquivo é otimizado automaticamente para PNG.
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
    </div>
  );
}
