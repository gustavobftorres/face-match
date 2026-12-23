import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Film,
  Grid,
  Image as ImageIcon,
  Instagram,
  Loader2,
  MessageCircle,
  Pause,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { getClientStaticLogoPath } from "@/lib/host";
import { Tenant } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";
import {
  exportAnimatedVideo,
  exportStylizedPhoto,
  fetchOriginalPhotoFile,
  isVideoExportSupported,
  loadCanvasImage,
  loadOptionalCanvasImage,
  shareFileNatively,
  shareToInstagramFeed,
  shareToInstagramStories,
  triggerBlobDownload,
} from "@/lib/share-studio/export";
import {
  buildShareCaption,
  buildWhatsAppShareUrl,
  getShareFormat,
  SHARE_FORMAT_LIST,
} from "@/lib/share-studio/formats";
import { ShareAspectRatio, ShareBrandProfile, ShareExportResult, ShareMediaMode } from "@/lib/share-studio/types";

const NO_FRAME_ID = "none";

interface PhotoShareStudioProps {
  photoUrl: string;
  fileName?: string;
  eventName: string;
  tenant?: Tenant | null;
  theme: ClientThemeConfig;
  profile: ShareBrandProfile;
}

type ShareAction = "story" | "feed" | "whatsapp" | "download";

export function PhotoShareStudio({
  photoUrl,
  fileName = "foto.jpg",
  eventName,
  tenant,
  theme,
  profile,
}: PhotoShareStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalFileRef = useRef<File | null>(null);
  const preparedByFormatRef = useRef<Partial<Record<ShareAspectRatio, ShareExportResult>>>({});

  const [format, setFormat] = useState<ShareAspectRatio>(profile.defaultFormat);
  const [selectedFrameId, setSelectedFrameId] = useState<string>(NO_FRAME_ID);
  const [mediaMode, setMediaMode] = useState<ShareMediaMode>("photo");
  const [isPlaying, setIsPlaying] = useState(true);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [exportingAction, setExportingAction] = useState<ShareAction | null>(null);
  const [videoProgress, setVideoProgress] = useState<number>(0);

  const videoSupported = useMemo(() => isVideoExportSupported(), []);
  const hasBrandFrames = profile.presets.length > 0;
  const isNormalPhoto = selectedFrameId === NO_FRAME_ID || !hasBrandFrames;
  const activePreset = useMemo(
    () => (isNormalPhoto ? null : profile.presets.find((item) => item.id === selectedFrameId) ?? profile.presets[0] ?? null),
    [isNormalPhoto, profile.presets, selectedFrameId]
  );
  const formatSpec = useMemo(() => getShareFormat(format), [format]);

  useEffect(() => {
    let cancelled = false;
    let revokePhoto: (() => void) | undefined;
    let revokeLogo: (() => void) | undefined;

    const loadAssets = async () => {
      setLoadingAssets(true);
      setAssetError(null);
      originalFileRef.current = null;
      preparedByFormatRef.current = {};
      try {
        const logoUrl = tenant?.branding.logo_url || getClientStaticLogoPath(tenant?.slug || profile.key);
        const [loadedPhoto, loadedLogo, originalFile] = await Promise.all([
          loadCanvasImage(photoUrl),
          loadOptionalCanvasImage(logoUrl),
          fetchOriginalPhotoFile(photoUrl, fileName).catch(() => null),
        ]);
        if (cancelled) {
          loadedPhoto.revoke();
          loadedLogo?.revoke();
          return;
        }
        revokePhoto = loadedPhoto.revoke;
        revokeLogo = loadedLogo?.revoke;
        originalFileRef.current = originalFile;
        setPhotoImg(loadedPhoto.image);
        setLogoImg(loadedLogo?.image ?? null);
      } catch (error) {
        if (!cancelled) {
          setAssetError(error instanceof Error ? error.message : "Erro ao preparar foto.");
        }
      } finally {
        if (!cancelled) setLoadingAssets(false);
      }
    };

    void loadAssets();
    return () => {
      cancelled = true;
      revokePhoto?.();
      revokeLogo?.();
    };
  }, [photoUrl, fileName, tenant?.branding.logo_url, tenant?.slug, profile.key]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photoImg || !activePreset) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const previewWidth = 540;
    const previewHeight = Math.round((previewWidth * formatSpec.height) / formatSpec.width);
    canvas.width = previewWidth;
    canvas.height = previewHeight;

    const renderFrame = (timeSec: number, animated: boolean) => {
      activePreset.render({
        ctx,
        width: previewWidth,
        height: previewHeight,
        image: photoImg,
        logo: logoImg,
        theme,
        palette: theme.motifPalette,
        brandName: profile.brandName,
        brandHandle: profile.brandHandle,
        eventName,
        timeSec,
        animated,
      });
    };

    if (mediaMode === "photo" || !isPlaying) {
      renderFrame(0, false);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      renderFrame((now - start) / 1000, true);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [photoImg, logoImg, activePreset, formatSpec, mediaMode, isPlaying, theme, profile, eventName]);

  useEffect(() => {
    preparedByFormatRef.current = {};
    if (!photoImg || !activePreset || mediaMode !== "photo") return;
    let cancelled = false;
    const secondaryFormat: ShareAspectRatio = format === "story" ? "portrait" : "story";

    const prepareFor = (targetFormat: ShareAspectRatio) =>
      exportStylizedPhoto({
        preset: activePreset,
        format: targetFormat,
        image: photoImg,
        logo: logoImg,
        theme,
        brandSlug: tenant?.slug || profile.key,
        brandName: profile.brandName,
        brandHandle: profile.brandHandle,
        eventName,
        durationMs: profile.animationDurationMs,
      });

    void prepareFor(format)
      .then((res) => {
        if (cancelled) return;
        preparedByFormatRef.current[format] = res;
        return prepareFor(secondaryFormat).then((other) => {
          if (!cancelled) preparedByFormatRef.current[secondaryFormat] = other;
        });
      })
      .catch(() => {
        if (!cancelled) preparedByFormatRef.current = {};
      });

    return () => {
      cancelled = true;
    };
  }, [photoImg, logoImg, activePreset, format, mediaMode, theme, tenant?.slug, profile, eventName]);

  const selectFrame = (frameId: string) => {
    setSelectedFrameId(frameId);
    if (frameId === NO_FRAME_ID) {
      setMediaMode("photo");
    }
  };

  const resolveExportResult = async (targetFormat: ShareAspectRatio): Promise<ShareExportResult> => {
    if (!activePreset) {
      const file = originalFileRef.current ?? (await fetchOriginalPhotoFile(photoUrl, fileName));
      originalFileRef.current = file;
      return {
        file,
        blob: file,
        mimeType: file.type || "image/jpeg",
        isVideo: false,
      };
    }

    if (!photoImg) {
      throw new Error("Imagem ainda não carregada.");
    }

    const exportParams = {
      preset: activePreset,
      format: targetFormat,
      image: photoImg,
      logo: logoImg,
      theme,
      brandSlug: tenant?.slug || profile.key,
      brandName: profile.brandName,
      brandHandle: profile.brandHandle,
      eventName,
      durationMs: profile.animationDurationMs,
    };

    if (mediaMode === "video") {
      return exportAnimatedVideo(exportParams, (pct) => setVideoProgress(pct));
    }

    return preparedByFormatRef.current[targetFormat] ?? (await exportStylizedPhoto(exportParams));
  };

  const handleAction = async (action: ShareAction) => {
    if (exportingAction) return;
    setExportingAction(action);
    setVideoProgress(0);
    try {
      const targetFormat: ShareAspectRatio =
        action === "story" ? "story" : action === "feed" ? "portrait" : format;
      const result = await resolveExportResult(targetFormat);

      if (action === "download") {
        triggerBlobDownload(result.blob, result.file.name);
        toast.success(result.isVideo ? "Vídeo salvo!" : "Foto salva!");
        return;
      }

      if (action === "story") {
        const outcome = await shareToInstagramStories(result.file);
        if (outcome === "shared") {
          toast.success("Enviado para o compartilhamento!");
        } else if (outcome === "opened_instagram") {
          toast.success("Mídia salva! Abrindo Stories do Instagram...");
        } else if (outcome === "downloaded_desktop") {
          toast.info("Foto salva e Instagram aberto. No celular, abre direto nos Stories.");
        }
        return;
      }

      if (action === "feed") {
        const outcome = await shareToInstagramFeed(result.file);
        if (outcome === "shared") {
          toast.success("Enviado para o compartilhamento!");
        } else if (outcome === "opened_instagram") {
          toast.success("Mídia salva! Abrindo criação de post no Instagram...");
        } else if (outcome === "downloaded_desktop") {
          toast.info("Foto salva e Instagram aberto para criar o post no Feed.");
        }
        return;
      }

      const pageUrl = typeof window !== "undefined" ? window.location.href : "";
      const caption = buildShareCaption(profile.brandName, eventName, pageUrl);
      const shareOutcome = await shareFileNatively(
        result.file,
        `${profile.brandName} · ${eventName || "Minha foto"}`,
        caption
      );
      if (shareOutcome === "shared") {
        toast.success("Compartilhado!");
        return;
      }
      if (shareOutcome === "cancelled") {
        return;
      }

      triggerBlobDownload(result.blob, result.file.name);
      window.open(buildWhatsAppShareUrl(caption), "_blank", "noopener,noreferrer");
      toast.success("Mídia baixada! Anexe no WhatsApp.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao compartilhar.");
    } finally {
      setExportingAction(null);
      setVideoProgress(0);
    }
  };

  const disabled = loadingAssets || Boolean(assetError) || Boolean(exportingAction);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 overflow-auto grid grid-cols-1 md:grid-cols-12 gap-5 p-4 sm:p-6">
        <div className="md:col-span-6 flex items-center justify-center">
          <div
            className="relative flex items-center justify-center rounded-2xl border p-2.5 w-full max-w-[320px]"
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            {loadingAssets ? (
              <div
                className="w-full aspect-9/16 max-h-[50dvh] rounded-xl animate-pulse flex items-center justify-center"
                style={{ backgroundColor: theme.surfaceMutedBg }}
              >
                <Loader2 className="h-6 w-6 animate-spin" style={{ color: theme.inkMuted }} />
              </div>
            ) : assetError ? (
              <div className="p-6 text-center">
                <p className="text-xs font-medium" style={{ color: theme.ink }}>
                  {assetError}
                </p>
              </div>
            ) : isNormalPhoto ? (
              <img
                src={photoUrl}
                alt={fileName}
                className="w-auto max-w-full max-h-[50dvh] rounded-xl shadow-md object-contain block"
              />
            ) : (
              <canvas
                ref={canvasRef}
                className="w-auto max-w-full max-h-[50dvh] rounded-xl shadow-md block"
              />
            )}

            {!loadingAssets && !assetError && !isNormalPhoto && mediaMode === "video" && (
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                aria-label={isPlaying ? "Pausar prévia" : "Reproduzir prévia"}
                className="absolute bottom-4 right-4 inline-flex items-center justify-center h-8 w-8 rounded-full shadow-md cursor-pointer backdrop-blur-xs"
                style={{ backgroundColor: "rgba(15, 17, 21, 0.8)", color: "#FFFFFF" }}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-6 flex flex-col justify-center space-y-5">
          {hasBrandFrames && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: theme.inkMuted }}>
                Moldura
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => selectFrame(NO_FRAME_ID)}
                  className="flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left cursor-pointer transition-all"
                  style={{
                    borderColor: isNormalPhoto ? theme.primary : theme.border,
                    backgroundColor: isNormalPhoto ? theme.accentSoft : theme.surfaceBg,
                  }}
                >
                  <ImageIcon className="h-3.5 w-3.5" style={{ color: theme.inkMuted }} />
                  <span className="text-xs font-semibold leading-tight" style={{ color: theme.ink }}>
                    Sem moldura
                  </span>
                </button>

                {profile.presets.map((preset) => {
                  const selected = !isNormalPhoto && activePreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectFrame(preset.id)}
                      className="flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left cursor-pointer transition-all"
                      style={{
                        borderColor: selected ? theme.primary : theme.border,
                        backgroundColor: selected ? theme.accentSoft : theme.surfaceBg,
                      }}
                    >
                      <div className="flex items-center gap-1">
                        {preset.previewColors.map((color, idx) => (
                          <span
                            key={`${preset.id}-${idx}`}
                            className="h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold leading-tight" style={{ color: theme.ink }}>
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className={`grid gap-3 ${hasBrandFrames ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: theme.inkMuted }}>
                Formato
              </span>
              <div
                className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                {SHARE_FORMAT_LIST.map((item) => {
                  const selected = format === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFormat(item.id)}
                      className="h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        backgroundColor: selected ? theme.ink : "transparent",
                        color: selected ? theme.surfaceBg : theme.ink,
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {hasBrandFrames && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: theme.inkMuted }}>
                  Mídia
                </span>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
                >
                  <button
                    type="button"
                    onClick={() => setMediaMode("photo")}
                    className="inline-flex items-center justify-center gap-1 h-8 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: mediaMode === "photo" ? theme.ink : "transparent",
                      color: mediaMode === "photo" ? theme.surfaceBg : theme.ink,
                    }}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Foto</span>
                  </button>
                  <button
                    type="button"
                    disabled={!videoSupported || isNormalPhoto}
                    onClick={() => {
                      setMediaMode("video");
                      setIsPlaying(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 h-8 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    style={{
                      backgroundColor: mediaMode === "video" ? theme.ink : "transparent",
                      color: mediaMode === "video" ? theme.surfaceBg : theme.ink,
                    }}
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Vídeo</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {exportingAction && mediaMode === "video" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]" style={{ color: theme.inkMuted }}>
                <span>Gerando vídeo...</span>
                <span className="font-medium" style={{ color: theme.ink }}>
                  {videoProgress}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: theme.surfaceMutedBg }}>
                <div
                  className="h-full transition-all duration-150"
                  style={{ width: `${videoProgress}%`, backgroundColor: theme.primary }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div
        className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 px-4 py-3 sm:px-6 border-t"
        style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => void handleAction("download")}
          className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 border text-xs font-medium cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
          style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
        >
          {exportingAction === "download" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span>Baixar</span>
        </button>

        <div className="contents sm:flex sm:items-center sm:gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleAction("whatsapp")}
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 border text-xs font-medium cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
          >
            {exportingAction === "whatsapp" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageCircle className="h-3.5 w-3.5" />
            )}
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleAction("feed")}
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-90 ${theme.buttonRadiusClass} ${
              format === "portrait" ? "" : "border"
            }`}
            style={
              format === "portrait"
                ? { backgroundColor: theme.primary, color: theme.primaryText }
                : { borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }
            }
          >
            {exportingAction === "feed" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Grid className="h-3.5 w-3.5" />
            )}
            <span>Feed</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => void handleAction("story")}
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 text-xs font-semibold cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-90 ${theme.buttonRadiusClass} ${
              format === "story" ? "" : "border"
            }`}
            style={
              format === "story"
                ? { backgroundColor: theme.primary, color: theme.primaryText }
                : { borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }
            }
          >
            {exportingAction === "story" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Instagram className="h-3.5 w-3.5" />
            )}
            <span>Story</span>
          </button>
        </div>
      </div>
    </div>
  );
}
