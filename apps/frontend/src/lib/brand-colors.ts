export const BRAND_COLOR_KEYS = ["background", "surface", "text", "primary", "secondary", "accent"] as const;

export type BrandColorKey = (typeof BRAND_COLOR_KEYS)[number];
export type BrandColors = Record<BrandColorKey, string>;

export const MIN_TEXT_CONTRAST = 4.5;

const HEX_PATTERN = /^#[0-9a-f]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_PATTERN.test(value.trim().toLowerCase());
}

export function isCompleteBrandColors(colors: Partial<Record<string, string>> | null | undefined): colors is BrandColors {
  return !!colors && BRAND_COLOR_KEYS.every((key) => isHexColor(colors[key]));
}

function channels(hex: string): [number, number, number] {
  const clean = hex.trim().toLowerCase();
  return [1, 3, 5].map((index) => parseInt(clean.slice(index, index + 2), 16)) as [number, number, number];
}

function toHex(values: number[]): string {
  return `#${values.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
}

export function mixColors(color: string, other: string, weight: number): string {
  const a = channels(color);
  const b = channels(other);
  return toHex(a.map((value, index) => value * (1 - weight) + b[index] * weight));
}

export function withAlpha(color: string, alpha: number): string {
  const [red, green, blue] = channels(color);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function luminance(color: string): number {
  const [red, green, blue] = channels(color).map((value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableTextOn(background: string, dark = "#111111"): string {
  return contrastRatio("#ffffff", background) >= contrastRatio(dark, background) ? "#ffffff" : dark;
}

export function darken(color: string, amount: number): string {
  return mixColors(color, "#000000", amount);
}

export function brandContrastIssues(colors: BrandColors): string[] {
  const issues: string[] = [];
  if (contrastRatio(colors.text, colors.background) < MIN_TEXT_CONTRAST) {
    issues.push("O texto precisa de mais contraste com o fundo da página.");
  }
  if (contrastRatio(colors.text, colors.surface) < MIN_TEXT_CONTRAST) {
    issues.push("O texto precisa de mais contraste com a cor dos cartões.");
  }
  return issues;
}

export function deriveMotifPalette(colors: BrandColors): string[] {
  return [
    colors.accent,
    mixColors(colors.primary, colors.background, 0.45),
    mixColors(colors.secondary, colors.background, 0.35),
    colors.primary,
    colors.secondary,
    mixColors(colors.accent, colors.secondary, 0.4),
  ];
}
