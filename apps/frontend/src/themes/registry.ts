import { ClientThemeKey, Tenant } from "@/lib/tenant-api";
import { ClientThemeConfig } from "./types";
import {
  BrandColors,
  contrastRatio,
  darken,
  deriveMotifPalette,
  isCompleteBrandColors,
  mixColors,
  withAlpha,
} from "@/lib/brand-colors";

export const CLIENT_THEMES: Record<ClientThemeKey, ClientThemeConfig> = {
  siqui: {
    key: "siqui",
    canvasBg: "#FCF9F2",
    surfaceBg: "#FFFFFF",
    surfaceMutedBg: "#F4EFE3",
    ink: "#211E1D",
    inkMuted: "#6E675F",
    border: "rgba(33, 30, 29, 0.10)",
    primary: "#E6511A",
    primaryHover: "#CC4412",
    primaryText: "#FFFFFF",
    secondary: "#6D238E",
    accent: "#F7B519",
    accentSoft: "#FDECE5",
    dotPalette: ["#E6511A", "#F7B519", "#BA78D3", "#82C5B6", "#F383AA"],
    motifPalette: ["#F7B519", "#F383AA", "#BA78D3", "#E6511A", "#6D238E", "#82C5B6"],
    cardRadiusClass: "rounded-[28px] sm:rounded-[32px]",
    buttonRadiusClass: "rounded-full",
    eyebrowText: "SIQUI · FLORIANÓPOLIS",
    defaultTagline: "Se não for quebrar, fica em casa!",
    heroTitlePrefix: "Encontre",
    heroTitleHighlight: "suas fotos",
    emptyStateTitle: "Nenhum álbum publicado ainda",
    emptyStateBody: "Assim que os próximos eventos da Siqui forem publicados, eles aparecerão aqui.",
    footerLine: "Siqui · Memórias da pista em um clique.",
    isMonoMeta: false,
  },
  anyclub: {
    key: "anyclub",
    canvasBg: "#FAF6F0",
    surfaceBg: "#FFFFFF",
    surfaceMutedBg: "#F3EAE0",
    ink: "#1C1917",
    inkMuted: "#665E57",
    border: "rgba(28, 25, 23, 0.10)",
    primary: "#C61F61",
    primaryHover: "#A61850",
    primaryText: "#FFFFFF",
    secondary: "#9D174D",
    accent: "#FF6F4A",
    accentSoft: "#FDE8F0",
    dotPalette: ["#C61F61", "#FF6F4A", "#F5B700", "#0284C7", "#EC4899"],
    motifPalette: ["#FFD23F", "#FF6F4A", "#E59A00", "#C61F61", "#9D174D", "#FF3B8B"],
    cardRadiusClass: "rounded-[28px]",
    buttonRadiusClass: "rounded-full",
    eyebrowText: "ANYCLUB · FLORIPA",
    defaultTagline: "any pace. any sport. any club",
    heroTitlePrefix: "Reencontre seu",
    heroTitleHighlight: "melhor pace",
    emptyStateTitle: "Próximos álbuns do AnyClub em breve",
    emptyStateBody: "Os registros das corridas e encontros estarão disponíveis aqui assim que forem publicados.",
    footerLine: "ANYCLUB · any pace. any sport. any club.",
    isMonoMeta: false,
  },
  apogee: {
    key: "apogee",
    canvasBg: "#F5F2EB",
    surfaceBg: "#FFFFFF",
    surfaceMutedBg: "#EAE5DA",
    ink: "#0B1020",
    inkMuted: "#4B5568",
    border: "rgba(11, 16, 32, 0.12)",
    primary: "#0047D1",
    primaryHover: "#0038A8",
    primaryText: "#FFFFFF",
    secondary: "#0B1020",
    accent: "#0057FF",
    accentSoft: "#E6EEFF",
    dotPalette: ["#0057FF", "#0B1020", "#3B82F6", "#64748B", "#0284C7"],
    motifPalette: ["#0057FF", "#3B82F6", "#64748B", "#0047D1", "#0B1020", "#0284C7"],
    cardRadiusClass: "rounded-2xl",
    buttonRadiusClass: "rounded-xl",
    eyebrowText: "APOGEE · COMMUNITY",
    defaultTagline: "We are building the future",
    heroTitlePrefix: "Encontre suas fotos",
    heroTitleHighlight: "nos eventos Apogee",
    emptyStateTitle: "Nenhuma cobertura publicada ainda",
    emptyStateBody: "Os álbuns de workshops, meetups e encontros da comunidade Apogee aparecerão aqui.",
    footerLine: "APOGEE · Building the future in Florianópolis.",
    isMonoMeta: true,
  },
  custom: {
    key: "custom",
    canvasBg: "#F8F9FA",
    surfaceBg: "#FFFFFF",
    surfaceMutedBg: "#EEF0F4",
    ink: "#0F1115",
    inkMuted: "#5A6070",
    border: "rgba(15, 17, 21, 0.10)",
    primary: "#0D9488",
    primaryHover: "#0F766E",
    primaryText: "#FFFFFF",
    secondary: "#0F1115",
    accent: "#14B8A6",
    accentSoft: "#E6F7F5",
    dotPalette: ["#0D9488", "#0F1115", "#2563EB", "#64748B"],
    motifPalette: ["#14B8A6", "#5EEAD4", "#94A3B8", "#0D9488", "#0F1115", "#2563EB"],
    cardRadiusClass: "rounded-2xl",
    buttonRadiusClass: "rounded-full",
    eyebrowText: "GALERIA DE EVENTOS",
    defaultTagline: "Selecione um evento e envie uma selfie.",
    heroTitlePrefix: "Encontre",
    heroTitleHighlight: "suas fotos",
    emptyStateTitle: "Nenhum evento publicado ainda",
    emptyStateBody: "Assim que o organizador publicar o primeiro álbum, ele aparecerá aqui.",
    footerLine: "Powered by Face Match.",
    isMonoMeta: false,
  },
};

export function resolveThemeByKey(key?: string | null): ClientThemeConfig {
  if (key && key in CLIENT_THEMES) {
    return CLIENT_THEMES[key as ClientThemeKey];
  }
  return CLIENT_THEMES.custom;
}

export function applyBrandColors(base: ClientThemeConfig, colors: BrandColors): ClientThemeConfig {
  const labelCandidates = ["#FFFFFF", colors.text, "#111111"];
  const primaryText = labelCandidates.reduce((best, candidate) =>
    contrastRatio(candidate, colors.primary) > contrastRatio(best, colors.primary) ? candidate : best
  );
  return {
    ...base,
    canvasBg: colors.background,
    surfaceBg: colors.surface,
    surfaceMutedBg: mixColors(colors.background, colors.text, 0.05),
    ink: colors.text,
    inkMuted: mixColors(colors.text, colors.background, 0.36),
    border: withAlpha(colors.text, 0.1),
    primary: colors.primary,
    primaryHover: darken(colors.primary, 0.14),
    primaryText,
    secondary: colors.secondary,
    accent: colors.accent,
    accentSoft: mixColors(colors.primary, colors.background, 0.88),
    dotPalette: [colors.primary, colors.accent, colors.secondary, mixColors(colors.primary, colors.accent, 0.5)],
    motifPalette: deriveMotifPalette(colors),
  };
}

export type BrandedClient = Pick<Tenant, "theme_key" | "slug" | "branding" | "tagline">;

export function usesCustomBrandColors(tenant: BrandedClient): boolean {
  const base = resolveThemeByKey(tenant.theme_key || tenant.slug);
  const palette = tenant.branding?.palette;
  if (!isCompleteBrandColors(tenant.branding?.colors)) {
    return false;
  }
  return base.key === "custom" || (!!palette && palette !== base.key);
}

export function resolveClientTheme(tenant: BrandedClient | null): ClientThemeConfig {
  if (!tenant) {
    return CLIENT_THEMES.custom;
  }
  const base = resolveThemeByKey(tenant.theme_key || tenant.slug);
  const withTagline = { ...base, defaultTagline: tenant.tagline || base.defaultTagline };
  const colors = tenant.branding?.colors;
  if (usesCustomBrandColors(tenant) && isCompleteBrandColors(colors)) {
    return applyBrandColors(withTagline, colors);
  }
  return withTagline;
}
