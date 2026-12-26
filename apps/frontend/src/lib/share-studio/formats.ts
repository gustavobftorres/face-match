import { ShareAspectRatio, ShareFormatSpec } from "./types";

export const SHARE_FORMATS: Record<ShareAspectRatio, ShareFormatSpec> = {
  story: {
    id: "story",
    label: "Story",
    shortLabel: "Story",
    ratioLabel: "9:16",
    width: 1080,
    height: 1920,
    videoWidth: 720,
    videoHeight: 1280,
  },
  portrait: {
    id: "portrait",
    label: "Feed",
    shortLabel: "Feed",
    ratioLabel: "4:5",
    width: 1080,
    height: 1350,
    videoWidth: 720,
    videoHeight: 900,
  },
};

export const SHARE_FORMAT_LIST: ShareFormatSpec[] = [
  SHARE_FORMATS.story,
  SHARE_FORMATS.portrait,
];

export function getShareFormat(id: ShareAspectRatio): ShareFormatSpec {
  return SHARE_FORMATS[id] ?? SHARE_FORMATS.story;
}

export interface DrawCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function computeCoverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  zoom = 1
): DrawCropRect {
  if (sourceWidth <= 0 || sourceHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, sourceWidth), sh: Math.max(1, sourceHeight) };
  }
  const safeZoom = Math.max(1, zoom);
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;
  let baseSw = sourceWidth;
  let baseSh = sourceHeight;
  if (sourceRatio > targetRatio) {
    baseSw = sourceHeight * targetRatio;
  } else {
    baseSh = sourceWidth / targetRatio;
  }
  const sw = baseSw / safeZoom;
  const sh = baseSh / safeZoom;
  const sx = (sourceWidth - sw) / 2;
  const sy = (sourceHeight - sh) / 2;
  return { sx, sy, sw, sh };
}

export function extractInstagramHandle(instagramUrl?: string | null, fallback = ""): string {
  if (!instagramUrl) return fallback;
  const cleaned = instagramUrl.trim().replace(/\/+$/, "");
  if (!cleaned) return fallback;
  if (cleaned.startsWith("@")) return cleaned;
  const match = cleaned.match(/instagram\.com\/([^/?#]+)/i);
  if (match && match[1]) {
    return `@${match[1].replace(/^@/, "")}`;
  }
  return fallback;
}

export function sanitizeSlugSegment(value: string, fallback: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

export function normalizeBaseMimeType(mimeType?: string | null, fallback = "image/jpeg"): string {
  const base = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (!base || base === "application/octet-stream") {
    return fallback;
  }
  return base;
}

export function extensionForMimeType(mimeType: string): string {
  const base = normalizeBaseMimeType(mimeType, "image/jpeg");
  if (base === "image/jpeg" || base === "image/jpg") return "jpg";
  if (base === "image/png") return "png";
  if (base === "image/webp") return "webp";
  if (base === "video/mp4") return "mp4";
  if (base === "video/webm") return "webm";
  return "jpg";
}

export function normalizeShareFileName(fileName: string, mimeType: string): string {
  const ext = extensionForMimeType(mimeType);
  const trimmed = (fileName || "").trim();
  const baseName = trimmed.replace(/\.[^/.]+$/, "").trim();
  const safeBase = baseName || "foto";
  return `${safeBase}.${ext}`;
}

export function buildShareFileName(
  brandSlug: string,
  presetId: string,
  format: ShareAspectRatio,
  extension: string
): string {
  const brand = sanitizeSlugSegment(brandSlug, "foto");
  const preset = sanitizeSlugSegment(presetId, "estilo");
  const ext = extension.replace(/^\./, "").toLowerCase() || "jpg";
  return `${brand}-${preset}-${format}.${ext}`;
}

export function buildShareCaption(brandName: string, eventName?: string | null, pageUrl?: string | null): string {
  const parts = [`Minha foto no ${eventName?.trim() || brandName}`];
  if (brandName && eventName && !eventName.toLowerCase().includes(brandName.toLowerCase())) {
    parts[0] = `${parts[0]} · ${brandName}`;
  }
  if (pageUrl) {
    parts.push(pageUrl);
  }
  return parts.join(" ");
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const MIN_STORY_VIDEO_DURATION_MS = 15_000;
export const STORY_VIDEO_FPS = 30;

export function resolveVideoDurationMs(requestedMs?: number): number {
  if (typeof requestedMs !== "number" || !Number.isFinite(requestedMs)) {
    return MIN_STORY_VIDEO_DURATION_MS;
  }
  return Math.max(MIN_STORY_VIDEO_DURATION_MS, Math.round(requestedMs));
}

export const PREFERRED_VIDEO_MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1.4D401E",
  "video/mp4;codecs=h264",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

export interface SupportedVideoMime {
  mimeType: string;
  baseMimeType: "video/mp4" | "video/webm";
  extension: "mp4" | "webm";
  instagramCompatible: boolean;
}

export function pickSupportedVideoMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): SupportedVideoMime | null {
  if (!isTypeSupported) return null;
  for (const candidate of PREFERRED_VIDEO_MIME_TYPES) {
    if (isTypeSupported(candidate)) {
      const isMp4 = candidate.startsWith("video/mp4");
      return {
        mimeType: candidate,
        baseMimeType: isMp4 ? "video/mp4" : "video/webm",
        extension: isMp4 ? "mp4" : "webm",
        instagramCompatible: isMp4,
      };
    }
  }
  return null;
}
