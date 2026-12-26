import { ClientThemeConfig } from "@/themes/types";
import {
  buildShareFileName,
  getShareFormat,
  normalizeBaseMimeType,
  normalizeShareFileName,
  pickSupportedVideoMimeType,
  resolveVideoDurationMs,
  STORY_VIDEO_FPS,
  SupportedVideoMime,
} from "./formats";
import { ShareAspectRatio, ShareExportResult, ShareFramePreset } from "./types";

export interface LoadedCanvasImage {
  image: HTMLImageElement;
  blob: Blob;
  objectUrl: string;
  revoke: () => void;
}

function getErrorName(error: unknown): string {
  if (error instanceof DOMException) return error.name;
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string") return name;
  }
  return "";
}

export function createNormalizedPhotoFile(blob: Blob, fileName: string): File {
  const mime = normalizeBaseMimeType(blob.type, "image/jpeg");
  const normalizedName = normalizeShareFileName(fileName, mime);
  return new File([blob], normalizedName, { type: mime });
}

export async function loadCanvasImage(url: string): Promise<LoadedCanvasImage> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Não foi possível carregar a imagem (${response.status})`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Falha ao decodificar imagem"));
      img.src = objectUrl;
    });
    return {
      image,
      blob,
      objectUrl,
      revoke: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export async function loadOptionalCanvasImage(url?: string | null): Promise<LoadedCanvasImage | null> {
  if (!url) return null;
  try {
    return await loadCanvasImage(url);
  } catch {
    return null;
  }
}

export interface ExportFrameParams {
  preset: ShareFramePreset;
  format: ShareAspectRatio;
  image: HTMLImageElement;
  logo: HTMLImageElement | null;
  theme: ClientThemeConfig;
  brandSlug: string;
  brandName: string;
  brandHandle: string;
  eventName: string;
  durationMs?: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), mimeType, quality);
  });
}

export async function exportStylizedPhoto(params: ExportFrameParams): Promise<ShareExportResult> {
  const spec = getShareFormat(params.format);
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D indisponível neste navegador.");
  }
  params.preset.render({
    ctx,
    width: spec.width,
    height: spec.height,
    image: params.image,
    logo: params.logo,
    theme: params.theme,
    palette: params.theme.motifPalette,
    brandName: params.brandName,
    brandHandle: params.brandHandle,
    eventName: params.eventName,
    timeSec: 0,
    animated: false,
  });

  let mimeType = "image/jpeg";
  let extension = "jpg";
  let blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
  if (!blob) {
    mimeType = "image/png";
    extension = "png";
    blob = await canvasToBlob(canvas, "image/png");
  }
  if (!blob) {
    throw new Error("Não foi possível gerar a imagem estilizada.");
  }

  const fileName = buildShareFileName(params.brandSlug, params.preset.id, params.format, extension);
  const file = new File([blob], fileName, { type: mimeType });
  return {
    file,
    blob,
    mimeType,
    isVideo: false,
  };
}

const VIDEO_BITRATE_BPS = 4_500_000;

export function hasWebCodecsVideoEncoder(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof VideoEncoder === "function" &&
    typeof VideoFrame === "function"
  );
}

export function getSupportedVideoInfo(): SupportedVideoMime | null {
  if (hasWebCodecsVideoEncoder()) {
    return {
      mimeType: "video/mp4",
      baseMimeType: "video/mp4",
      extension: "mp4",
      instagramCompatible: true,
    };
  }
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return null;
  }
  const probe = document.createElement("canvas");
  if (typeof probe.captureStream !== "function") {
    return null;
  }
  return pickSupportedVideoMimeType((mime) => MediaRecorder.isTypeSupported(mime));
}

export function isVideoExportSupported(): boolean {
  return Boolean(getSupportedVideoInfo());
}

async function exportAnimatedVideoWithWebCodecs(
  canvas: HTMLCanvasElement,
  renderAt: (elapsedMs: number) => void,
  durationMs: number,
  onProgress?: (percent: number) => void
): Promise<Blob | null> {
  if (!hasWebCodecsVideoEncoder()) {
    return null;
  }
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, canEncodeVideo } =
    await import("mediabunny");
  const quality = new Quality({ bitrate: VIDEO_BITRATE_BPS });
  const canEncodeAvc = await canEncodeVideo("avc", {
    width: canvas.width,
    height: canvas.height,
    quality,
    frameRate: STORY_VIDEO_FPS,
  });
  if (!canEncodeAvc) {
    return null;
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  const source = new CanvasSource(canvas, {
    codec: "avc",
    quality,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(source, { frameRate: STORY_VIDEO_FPS });
  await output.start();

  const totalFrames = Math.ceil((durationMs / 1000) * STORY_VIDEO_FPS);
  const frameDurationSec = 1 / STORY_VIDEO_FPS;

  try {
    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex += 1) {
      const timestampSec = frameIndex / STORY_VIDEO_FPS;
      renderAt(timestampSec * 1000);
      await source.add(timestampSec, frameDurationSec);
      onProgress?.(Math.min(99, Math.round(((frameIndex + 1) / totalFrames) * 100)));
      if (frameIndex % 15 === 14) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    source.close();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => void 0);
    throw error;
  }

  if (!target.buffer) {
    throw new Error("Não foi possível finalizar o vídeo MP4.");
  }
  onProgress?.(100);
  return new Blob([target.buffer], { type: "video/mp4" });
}

async function exportAnimatedVideoWithMediaRecorder(
  canvas: HTMLCanvasElement,
  renderAt: (elapsedMs: number) => void,
  durationMs: number,
  onProgress?: (percent: number) => void
): Promise<{ blob: Blob; supported: SupportedVideoMime }> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Seu navegador não suporta gravação de vídeo animado. Use o modo Foto.");
  }
  const supported = pickSupportedVideoMimeType((mime) => MediaRecorder.isTypeSupported(mime));
  if (!supported) {
    throw new Error("Nenhum formato de vídeo compatível encontrado neste navegador.");
  }
  if (typeof canvas.captureStream !== "function") {
    throw new Error("Captura de vídeo indisponível neste navegador.");
  }

  const stream = canvas.captureStream(STORY_VIDEO_FPS);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: supported.mimeType,
    videoBitsPerSecond: VIDEO_BITRATE_BPS,
  });

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const stopTracks = () => {
    stream.getTracks().forEach((track) => track.stop());
  };

  const startedPromise = new Promise<void>((resolve, reject) => {
    recorder.onstart = () => resolve();
    recorder.addEventListener("error", () => reject(new Error("Erro ao iniciar gravação do vídeo.")), { once: true });
  });

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      stopTracks();
      resolve(new Blob(chunks, { type: supported.baseMimeType }));
    };
    recorder.onerror = () => {
      stopTracks();
      reject(new Error("Erro ao gravar vídeo animado."));
    };
  });

  renderAt(0);
  recorder.start(1000);
  await startedPromise;
  const startTime = performance.now();
  const minFrameIntervalMs = 1000 / STORY_VIDEO_FPS;
  let lastRenderAt = startTime;

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startTime);
      const clamped = Math.min(elapsed, durationMs);
      if (now - lastRenderAt >= minFrameIntervalMs || elapsed >= durationMs) {
        renderAt(clamped);
        lastRenderAt = now;
        onProgress?.(Math.min(99, Math.round((clamped / durationMs) * 100)));
      }
      if (elapsed >= durationMs) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  if (recorder.state !== "inactive") {
    try {
      recorder.requestData();
    } catch {
      void 0;
    }
    recorder.stop();
  }

  const blob = await stopPromise;
  onProgress?.(100);
  return { blob, supported };
}

export async function exportAnimatedVideo(
  params: ExportFrameParams,
  onProgress?: (percent: number) => void
): Promise<ShareExportResult> {
  const spec = getShareFormat(params.format);
  const durationMs = resolveVideoDurationMs(params.durationMs);
  const canvas = document.createElement("canvas");
  canvas.width = spec.videoWidth;
  canvas.height = spec.videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Captura de vídeo indisponível neste navegador.");
  }

  const renderAt = (elapsedMs: number) => {
    params.preset.render({
      ctx,
      width: spec.videoWidth,
      height: spec.videoHeight,
      image: params.image,
      logo: params.logo,
      theme: params.theme,
      palette: params.theme.motifPalette,
      brandName: params.brandName,
      brandHandle: params.brandHandle,
      eventName: params.eventName,
      timeSec: elapsedMs / 1000,
      animated: true,
    });
  };

  let mp4Blob: Blob | null = null;
  if (hasWebCodecsVideoEncoder()) {
    try {
      mp4Blob = await exportAnimatedVideoWithWebCodecs(canvas, renderAt, durationMs, onProgress);
    } catch {
      mp4Blob = null;
    }
  }

  if (mp4Blob) {
    const fileName = buildShareFileName(params.brandSlug, `${params.preset.id}-animado`, params.format, "mp4");
    const file = new File([mp4Blob], fileName, { type: "video/mp4" });
    return {
      file,
      blob: mp4Blob,
      mimeType: "video/mp4",
      isVideo: true,
    };
  }

  const { blob, supported } = await exportAnimatedVideoWithMediaRecorder(
    canvas,
    renderAt,
    durationMs,
    onProgress
  );
  const fileName = buildShareFileName(
    params.brandSlug,
    `${params.preset.id}-animado`,
    params.format,
    supported.extension
  );
  const file = new File([blob], fileName, { type: supported.baseMimeType });
  return {
    file,
    blob,
    mimeType: supported.baseMimeType,
    isVideo: true,
  };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
}

export type NativeShareOutcome = "shared" | "cancelled" | "gesture_expired" | "unsupported";
export type MobilePlatform = "ios" | "android" | "desktop";
export type InstagramDestination = "story" | "feed";
export type InstagramShareOutcome =
  | "shared"
  | "ios_shared"
  | "ios_cancelled"
  | "ios_manual"
  | "android_fallback"
  | "gesture_expired"
  | "cancelled"
  | "downloaded_desktop"
  | "unsupported_video_format";

export interface InstagramShareResult {
  outcome: InstagramShareOutcome;
  platform: MobilePlatform;
  deepLink: string | null;
}

export function detectMobilePlatform(userAgent?: string, maxTouchPoints?: number): MobilePlatform {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const touchPoints =
    maxTouchPoints ?? (typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0);
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/macintosh/i.test(ua) && touchPoints > 1) return "ios";
  return "desktop";
}

export function buildInstagramDeepLink(
  platform: "ios" | "android",
  destination: InstagramDestination
): string {
  if (destination === "feed") {
    if (platform === "android") {
      return "intent://instagram.com/_n/camera/#Intent;package=com.instagram.android;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2F;end";
    }
    return "instagram://camera";
  }
  if (platform === "android") {
    return "intent://story-camera/#Intent;scheme=instagram;package=com.instagram.android;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2F;end";
  }
  return "instagram://story-camera";
}

export function buildInstagramStoriesDeepLink(platform: "ios" | "android"): string {
  return buildInstagramDeepLink(platform, "story");
}

export function buildInstagramFeedDeepLink(platform: "ios" | "android"): string {
  return buildInstagramDeepLink(platform, "feed");
}

export function canShareFileNatively(file: File): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  if (typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareFileOnlyNatively(file: File): Promise<NativeShareOutcome> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return "unsupported";
  }
  if (typeof navigator.canShare === "function") {
    let supported = false;
    try {
      supported = navigator.canShare({ files: [file] });
    } catch {
      supported = false;
    }
    if (!supported) {
      return "unsupported";
    }
  }
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (error) {
    const name = getErrorName(error);
    if (name === "AbortError") {
      return "cancelled";
    }
    if (name === "NotAllowedError") {
      return "gesture_expired";
    }
    return "unsupported";
  }
}

export function canCopyImageToClipboard(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.clipboard) &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem !== "undefined"
  );
}

async function convertImageBlobToPng(blob: Blob): Promise<Blob> {
  if (normalizeBaseMimeType(blob.type) === "image/png") {
    return blob;
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Falha ao converter imagem para cópia."));
      el.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D indisponível.");
    }
    ctx.drawImage(img, 0, 0);
    const pngBlob = await canvasToBlob(canvas, "image/png");
    if (!pngBlob) {
      throw new Error("Falha ao gerar PNG para cópia.");
    }
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function copyImageFileToClipboard(file: File): Promise<boolean> {
  if (!canCopyImageToClipboard()) {
    return false;
  }
  const baseMime = normalizeBaseMimeType(file.type, "image/jpeg");
  if (!baseMime.startsWith("image/")) {
    return false;
  }
  try {
    const item =
      baseMime === "image/png"
        ? new ClipboardItem({ "image/png": file })
        : new ClipboardItem({ "image/png": convertImageBlobToPng(file) });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

export async function shareToInstagram(
  file: File,
  destination: InstagramDestination
): Promise<InstagramShareResult> {
  const platform = detectMobilePlatform();
  const deepLink =
    platform === "desktop"
      ? destination === "feed"
        ? "https://www.instagram.com/"
        : null
      : buildInstagramDeepLink(platform, destination);

  if (normalizeBaseMimeType(file.type, "") === "video/webm") {
    return { outcome: "unsupported_video_format", platform, deepLink };
  }

  if (platform === "desktop") {
    triggerBlobDownload(file, file.name);
    return { outcome: "downloaded_desktop", platform, deepLink };
  }

  const nativeOutcome = await shareFileOnlyNatively(file);
  if (nativeOutcome === "gesture_expired") {
    return { outcome: "gesture_expired", platform, deepLink };
  }

  if (platform === "ios") {
    if (nativeOutcome === "shared") return { outcome: "ios_shared", platform, deepLink };
    if (nativeOutcome === "cancelled") return { outcome: "ios_cancelled", platform, deepLink };
    return { outcome: "ios_manual", platform, deepLink };
  }

  if (nativeOutcome === "shared") return { outcome: "shared", platform, deepLink };
  if (nativeOutcome === "cancelled") return { outcome: "cancelled", platform, deepLink };

  triggerBlobDownload(file, file.name);
  return { outcome: "android_fallback", platform, deepLink };
}

export async function shareToInstagramStories(file: File): Promise<InstagramShareResult> {
  return shareToInstagram(file, "story");
}

export async function shareToInstagramFeed(file: File): Promise<InstagramShareResult> {
  return shareToInstagram(file, "feed");
}

export async function shareFileNatively(
  file: File,
  title: string,
  text: string
): Promise<NativeShareOutcome> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return "unsupported";
  }
  if (typeof navigator.canShare === "function") {
    let supported = false;
    try {
      supported = navigator.canShare({ files: [file] });
    } catch {
      supported = false;
    }
    if (!supported) {
      return "unsupported";
    }
  }
  try {
    await navigator.share({ files: [file], title, text });
    return "shared";
  } catch (error) {
    const name = getErrorName(error);
    if (name === "AbortError") {
      return "cancelled";
    }
    if (name === "NotAllowedError") {
      return "gesture_expired";
    }
    return "unsupported";
  }
}

export async function fetchOriginalPhotoFile(url: string, fileName: string): Promise<File> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Não foi possível carregar a foto (${response.status})`);
  }
  const blob = await response.blob();
  return createNormalizedPhotoFile(blob, fileName);
}
