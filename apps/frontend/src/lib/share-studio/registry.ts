import { ClientThemeKey, Tenant } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";
import { extractInstagramHandle, MIN_STORY_VIDEO_DURATION_MS } from "./formats";
import { SIQUI_SHARE_PRESETS } from "./siqui-frames";
import { ShareBrandProfile } from "./types";

type ShareProfileFactory = (
  tenant: Pick<Tenant, "name" | "slug" | "instagram_url" | "theme_key"> | null,
  theme: ClientThemeConfig
) => ShareBrandProfile;

function buildDisabledProfile(
  key: ClientThemeKey,
  tenant: Pick<Tenant, "name" | "slug" | "instagram_url" | "theme_key"> | null
): ShareBrandProfile {
  return {
    key,
    enabled: false,
    brandName: tenant?.name || key,
    brandHandle: extractInstagramHandle(tenant?.instagram_url, ""),
    defaultFormat: "story",
    defaultFrameId: "",
    animationDurationMs: MIN_STORY_VIDEO_DURATION_MS,
    presets: [],
  };
}

const SHARE_BRAND_REGISTRY: Record<ClientThemeKey, ShareProfileFactory> = {
  siqui: (tenant) => ({
    key: "siqui",
    enabled: true,
    brandName: tenant?.name || "Siqui",
    brandHandle: extractInstagramHandle(tenant?.instagram_url, "@_siqui"),
    defaultFormat: "story",
    defaultFrameId: SIQUI_SHARE_PRESETS[0].id,
    animationDurationMs: MIN_STORY_VIDEO_DURATION_MS,
    presets: SIQUI_SHARE_PRESETS,
  }),
  anyclub: (tenant) => buildDisabledProfile("anyclub", tenant),
  apogee: (tenant) => buildDisabledProfile("apogee", tenant),
  custom: (tenant) => buildDisabledProfile("custom", tenant),
};

export function resolveShareBrandProfile(
  tenant: Pick<Tenant, "name" | "slug" | "instagram_url" | "theme_key"> | null,
  theme: ClientThemeConfig
): ShareBrandProfile {
  const key = (tenant?.theme_key || theme.key || "custom") as ClientThemeKey;
  const factory = SHARE_BRAND_REGISTRY[key] ?? SHARE_BRAND_REGISTRY.custom;
  return factory(tenant, theme);
}
