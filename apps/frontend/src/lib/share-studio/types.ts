import { ClientThemeConfig } from "@/themes/types";

export type ShareAspectRatio = "story" | "portrait";

export type ShareMediaMode = "photo" | "video";

export interface ShareFormatSpec {
  id: ShareAspectRatio;
  label: string;
  shortLabel: string;
  ratioLabel: string;
  width: number;
  height: number;
  videoWidth: number;
  videoHeight: number;
}

export interface ShareRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  image: HTMLImageElement;
  logo: HTMLImageElement | null;
  theme: ClientThemeConfig;
  palette: string[];
  brandName: string;
  brandHandle: string;
  eventName: string;
  timeSec: number;
  animated: boolean;
}

export type ShareFrameRenderer = (renderCtx: ShareRenderContext) => void;

export interface ShareFramePreset {
  id: string;
  label: string;
  description: string;
  previewColors: string[];
  supportsAnimation: boolean;
  render: ShareFrameRenderer;
}

export interface ShareBrandProfile {
  key: string;
  enabled: boolean;
  brandName: string;
  brandHandle: string;
  defaultFormat: ShareAspectRatio;
  defaultFrameId: string;
  animationDurationMs: number;
  presets: ShareFramePreset[];
}

export interface ShareExportResult {
  file: File;
  blob: Blob;
  mimeType: string;
  isVideo: boolean;
}
