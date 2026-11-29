import { ClientThemeKey } from "@/lib/tenant-api";

export interface ClientThemeConfig {
  key: ClientThemeKey;
  canvasBg: string;
  surfaceBg: string;
  surfaceMutedBg: string;
  ink: string;
  inkMuted: string;
  border: string;
  primary: string;
  primaryHover: string;
  primaryText: string;
  secondary: string;
  accent: string;
  accentSoft: string;
  dotPalette: string[];
  motifPalette: string[];
  cardRadiusClass: string;
  buttonRadiusClass: string;
  eyebrowText: string;
  defaultTagline: string;
  heroTitlePrefix: string;
  heroTitleHighlight: string;
  emptyStateTitle: string;
  emptyStateBody: string;
  footerLine: string;
  isMonoMeta: boolean;
}
