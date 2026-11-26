import { ClientThemeKey, Tenant } from "@/lib/tenant-api";
import { ClientThemeConfig } from "./types";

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

export function resolveClientTheme(tenant: Tenant | null): ClientThemeConfig {
  if (!tenant) {
    return CLIENT_THEMES.custom;
  }
  const base = resolveThemeByKey(tenant.theme_key || tenant.slug);
  const colors = tenant.branding?.colors || {};
  if (base.key !== "custom") {
    return {
      ...base,
      defaultTagline: tenant.tagline || base.defaultTagline,
    };
  }
  return {
    ...base,
    canvasBg: colors.background || base.canvasBg,
    surfaceBg: colors.surface || base.surfaceBg,
    ink: colors.text || base.ink,
    primary: colors.primary || base.primary,
    primaryHover: colors.secondary || base.primaryHover,
    secondary: colors.secondary || base.secondary,
    accent: colors.accent || base.accent,
    defaultTagline: tenant.tagline || base.defaultTagline,
  };
}
