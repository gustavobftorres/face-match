import { ClientThemeConfig } from "@/themes/types";
import { buildShareFileName, getShareFormat, pickSupportedVideoMimeType } from "./formats";
import { ShareAspectRatio, ShareExportResult, ShareFramePreset } from "./types";

export interface LoadedCanvasImage {
  image: HTMLImageElement;
  revoke: () => void;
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

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("Não foi possível gerar a imagem estilizada."));
      },
      "image/png",
      0.95
    );
  });

  const fileName = buildShareFileName(params.brandSlug, params.preset.id, params.format, "png");
  const file = new File([blob], fileName, { type: "image/png" });
  return {
    file,
    blob,
    mimeType: "image/png",
    isVideo: false,
  };
}

export function isVideoExportSupported(): boolean {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return false;
  }
  const probe = document.createElement("canvas");
  if (typeof probe.captureStream !== "function") {
    return false;
  }
  return Boolean(pickSupportedVideoMimeType((mime) => MediaRecorder.isTypeSupported(mime)));
}

export async function exportAnimatedVideo(
  params: ExportFrameParams,
  onProgress?: (percent: number) => void
): Promise<ShareExportResult> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Seu navegador não suporta gravação de vídeo animado. Use o modo Foto.");
  }
  const supported = pickSupportedVideoMimeType((mime) => MediaRecorder.isTypeSupported(mime));
  if (!supported) {
    throw new Error("Nenhum formato de vídeo compatível encontrado neste navegador.");
  }

  const spec = getShareFormat(params.format);
  const durationMs = params.durationMs ?? 5000;
  const canvas = document.createElement("canvas");
  canvas.width = spec.videoWidth;
  canvas.height = spec.videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof canvas.captureStream !== "function") {
    throw new Error("Captura de vídeo indisponível neste navegador.");
  }

  const stream = canvas.captureStream(30);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: supported.mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: supported.mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error("Erro ao gravar vídeo animado."));
    };
  });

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

  renderAt(0);
  recorder.start(250);
  const startTime = performance.now();

  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const clamped = Math.min(elapsed, durationMs);
      renderAt(clamped);
      onProgress?.(Math.min(100, Math.round((clamped / durationMs) * 100)));
      if (elapsed >= durationMs) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  if (recorder.state !== "inactive") {
    recorder.stop();
  }
  stream.getTracks().forEach((track) => track.stop());

  const blob = await stopPromise;
  const fileName = buildShareFileName(
    params.brandSlug,
    `${params.preset.id}-animado`,
    params.format,
    supported.extension
  );
  const file = new File([blob], fileName, { type: supported.mimeType });
  return {
    file,
    blob,
    mimeType: supported.mimeType,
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
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export type NativeShareOutcome = "shared" | "cancelled" | "unsupported";
export type MobilePlatform = "ios" | "android" | "desktop";
export type InstagramDestination = "story" | "feed";
export type InstagramShareOutcome =
  | "shared"
  | "cancelled"
  | "opened_instagram"
  | "downloaded_desktop";

export function detectMobilePlatform(userAgent?: string): MobilePlatform {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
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
    return "intent://story-camera#Intent;scheme=instagram;package=com.instagram.android;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2F;end";
  }
  return "instagram-stories://share";
}

export function buildInstagramStoriesDeepLink(platform: "ios" | "android"): string {
  return buildInstagramDeepLink(platform, "story");
}

export function buildInstagramFeedDeepLink(platform: "ios" | "android"): string {
  return buildInstagramDeepLink(platform, "feed");
}

export async function shareFileOnlyNatively(file: File): Promise<NativeShareOutcome> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return "unsupported";
  }
  if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
    return "unsupported";
  }
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "cancelled";
    }
    return "unsupported";
  }
}

export async function shareToInstagram(
  file: File,
  destination: InstagramDestination
): Promise<InstagramShareOutcome> {
  const nativeOutcome = await shareFileOnlyNatively(file);
  if (nativeOutcome === "shared" || nativeOutcome === "cancelled") {
    return nativeOutcome;
  }

  triggerBlobDownload(file, file.name);
  const platform = detectMobilePlatform();

  if (
    file.type === "image/png" &&
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem !== "undefined"
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
    } catch {
      void 0;
    }
  }

  if (platform === "ios" || platform === "android") {
    window.location.href = buildInstagramDeepLink(platform, destination);
    return "opened_instagram";
  }

  window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
  return "downloaded_desktop";
}

export async function shareToInstagramStories(file: File): Promise<InstagramShareOutcome> {
  return shareToInstagram(file, "story");
}

export async function shareToInstagramFeed(file: File): Promise<InstagramShareOutcome> {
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
  if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
    return "unsupported";
  }
  try {
    await navigator.share({ files: [file], title, text });
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return "cancelled";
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
  const mime = blob.type || "image/jpeg";
  return new File([blob], fileName, { type: mime });
}
