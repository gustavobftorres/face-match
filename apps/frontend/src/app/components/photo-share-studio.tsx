import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Grid,
  Image as ImageIcon,
  Instagram,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Share2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getClientStaticLogoPath } from "@/lib/host";
import { Tenant } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";
import {
  canCopyImageToClipboard,
  canShareFileNatively,
  copyImageFileToClipboard,
  createNormalizedPhotoFile,
  detectMobilePlatform,
  exportAnimatedVideo,
  exportStylizedPhoto,
  fetchOriginalPhotoFile,
  getSupportedVideoInfo,
  InstagramDestination,
  loadCanvasImage,
  loadOptionalCanvasImage,
  shareFileNatively,
  shareFileOnlyNatively,
  shareToInstagram,
  triggerBlobDownload,
} from "@/lib/share-studio/export";
import {
  buildShareCaption,
  buildWhatsAppShareUrl,
  getShareFormat,
  resolveVideoDurationMs,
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

type ShareHandoffKind =
  | "ready_to_share"
  | "ios_guide"
  | "ios_manual"
  | "android_fallback"
  | "desktop_guide"
  | "webm_notice";

interface ShareHandoffState {
  kind: ShareHandoffKind;
  action: ShareAction;
  destination: InstagramDestination;
  result: ShareExportResult;
  deepLink: string | null;
  savedHint?: boolean;
}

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
  const preparedVideoRef = useRef<Partial<Record<string, ShareExportResult>>>({});

  const [format, setFormat] = useState<ShareAspectRatio>(profile.defaultFormat);
  const [selectedFrameId, setSelectedFrameId] = useState<string>(NO_FRAME_ID);
  const [mediaMode, setMediaMode] = useState<ShareMediaMode>("photo");
  const [isPlaying, setIsPlaying] = useState(true);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [preparedPreviewUrl, setPreparedPreviewUrl] = useState<string | null>(null);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [exportingAction, setExportingAction] = useState<ShareAction | null>(null);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [handoff, setHandoff] = useState<ShareHandoffState | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  const videoInfo = useMemo(() => getSupportedVideoInfo(), []);
  const videoSupported = Boolean(videoInfo);
  const canCopyImage = useMemo(() => canCopyImageToClipboard(), []);
  const hasBrandFrames = profile.presets.length > 0;
  const isNormalPhoto = selectedFrameId === NO_FRAME_ID || !hasBrandFrames;
  const activePreset = useMemo(
    () => (isNormalPhoto ? null : profile.presets.find((item) => item.id === selectedFrameId) ?? profile.presets[0] ?? null),
    [isNormalPhoto, profile.presets, selectedFrameId]
  );
  const formatSpec = useMemo(() => getShareFormat(format), [format]);
  const showCanvas = !isNormalPhoto && (mediaMode === "video" || !preparedPreviewUrl);

  useEffect(() => {
    let cancelled = false;
    let revokePhoto: (() => void) | undefined;
    let revokeLogo: (() => void) | undefined;

    const loadAssets = async () => {
      setLoadingAssets(true);
      setAssetError(null);
      setHandoff(null);
      setCopiedFeedback(false);
      originalFileRef.current = null;
      preparedByFormatRef.current = {};
      preparedVideoRef.current = {};
      try {
        const logoUrl = tenant?.branding.logo_url || getClientStaticLogoPath(tenant?.slug || profile.key);
        const [loadedPhoto, loadedLogo] = await Promise.all([
          loadCanvasImage(photoUrl),
          loadOptionalCanvasImage(logoUrl),
        ]);
        if (cancelled) {
          loadedPhoto.revoke();
          loadedLogo?.revoke();
          return;
        }
        revokePhoto = loadedPhoto.revoke;
        revokeLogo = loadedLogo?.revoke;
        originalFileRef.current = createNormalizedPhotoFile(loadedPhoto.blob, fileName);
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
    if (!showCanvas) return;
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
  }, [showCanvas, photoImg, logoImg, activePreset, formatSpec, mediaMode, isPlaying, theme, profile, eventName]);

  useEffect(() => {
    preparedByFormatRef.current = {};
    setPreparedPreviewUrl(null);
    if (!photoImg || !activePreset || mediaMode !== "photo") return;
    let cancelled = false;
    let previewObjectUrl: string | null = null;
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
        previewObjectUrl = URL.createObjectURL(res.blob);
        setPreparedPreviewUrl(previewObjectUrl);
        return prepareFor(secondaryFormat).then((other) => {
          if (!cancelled) preparedByFormatRef.current[secondaryFormat] = other;
        });
      })
      .catch(() => {
        if (!cancelled) {
          preparedByFormatRef.current = {};
          setPreparedPreviewUrl(null);
        }
      });

    return () => {
      cancelled = true;
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [photoImg, logoImg, activePreset, format, mediaMode, theme, tenant?.slug, profile, eventName]);

  const clearHandoff = () => {
    setHandoff(null);
    setCopiedFeedback(false);
  };

  const selectFrame = (frameId: string) => {
    setSelectedFrameId(frameId);
    clearHandoff();
    if (frameId === NO_FRAME_ID) {
      setMediaMode("photo");
    }
  };

  const selectFormat = (nextFormat: ShareAspectRatio) => {
    setFormat(nextFormat);
    clearHandoff();
  };

  const selectMediaMode = (nextMode: ShareMediaMode) => {
    setMediaMode(nextMode);
    clearHandoff();
    if (nextMode === "video") {
      setIsPlaying(true);
    }
  };

  const getVideoCacheKey = (targetFormat: ShareAspectRatio) =>
    `${activePreset?.id ?? NO_FRAME_ID}:${targetFormat}:${eventName}`;

  const getReadyExportSync = (targetFormat: ShareAspectRatio): ShareExportResult | null => {
    if (!activePreset) {
      const file = originalFileRef.current;
      if (!file) return null;
      return {
        file,
        blob: file,
        mimeType: file.type || "image/jpeg",
        isVideo: false,
      };
    }

    if (mediaMode === "video") {
      return preparedVideoRef.current[getVideoCacheKey(targetFormat)] ?? null;
    }

    return preparedByFormatRef.current[targetFormat] ?? null;
  };

  const generateExportAsync = async (targetFormat: ShareAspectRatio): Promise<ShareExportResult> => {
    if (!activePreset) {
      const file = await fetchOriginalPhotoFile(photoUrl, fileName);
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
      const videoResult = await exportAnimatedVideo(exportParams, (pct) => setVideoProgress(pct));
      preparedVideoRef.current[getVideoCacheKey(targetFormat)] = videoResult;
      return videoResult;
    }

    const photoResult = await exportStylizedPhoto(exportParams);
    preparedByFormatRef.current[targetFormat] = photoResult;
    return photoResult;
  };

  const dispatchReadyShare = async (action: ShareAction, result: ShareExportResult) => {
    if (action === "download") {
      triggerBlobDownload(result.blob, result.file.name);
      toast.success(result.isVideo ? "Vídeo salvo!" : "Foto salva!");
      return;
    }

    if (action === "story" || action === "feed") {
      const destination: InstagramDestination = action === "story" ? "story" : "feed";
      const shareResult = await shareToInstagram(result.file, destination);

      if (shareResult.outcome === "shared") {
        clearHandoff();
        toast.success(
          destination === "story"
            ? "Enviado! Escolha Stories no Instagram."
            : "Enviado para o Instagram!"
        );
        return;
      }

      if (shareResult.outcome === "cancelled") {
        return;
      }

      if (shareResult.outcome === "gesture_expired") {
        setHandoff({
          kind: "ready_to_share",
          action,
          destination,
          result,
          deepLink: shareResult.deepLink,
        });
        return;
      }

      if (shareResult.outcome === "unsupported_video_format") {
        setHandoff({
          kind: "webm_notice",
          action,
          destination,
          result,
          deepLink: shareResult.deepLink,
        });
        return;
      }

      if (shareResult.outcome === "ios_shared" || shareResult.outcome === "ios_cancelled") {
        setHandoff({
          kind: "ios_guide",
          action,
          destination,
          result,
          deepLink: shareResult.deepLink,
          savedHint: shareResult.outcome === "ios_shared",
        });
        return;
      }

      if (shareResult.outcome === "ios_manual") {
        setHandoff({
          kind: "ios_manual",
          action,
          destination,
          result,
          deepLink: shareResult.deepLink,
        });
        return;
      }

      if (shareResult.outcome === "android_fallback") {
        setHandoff({
          kind: "android_fallback",
          action,
          destination,
          result,
          deepLink: shareResult.deepLink,
        });
        toast.success("Mídia salva na galeria!");
        return;
      }

      setHandoff({
        kind: "desktop_guide",
        action,
        destination,
        result,
        deepLink: shareResult.deepLink,
      });
      toast.info(
        destination === "story"
          ? "Arquivo salvo! Publique nos Stories pelo celular."
          : "Arquivo salvo! Abra o Instagram para postar no Feed."
      );
      return;
    }

    const pageUrl = typeof window !== "undefined" ? window.location.href : "";
    const caption = buildShareCaption(profile.brandName, eventName, pageUrl);
    const platform = detectMobilePlatform();

    if (platform !== "desktop") {
      const shareOutcome = await shareFileNatively(
        result.file,
        `${profile.brandName} · ${eventName || "Minha foto"}`,
        caption
      );
      if (shareOutcome === "shared") {
        clearHandoff();
        toast.success("Compartilhado!");
        return;
      }
      if (shareOutcome === "cancelled") {
        return;
      }
      if (shareOutcome === "gesture_expired") {
        setHandoff({
          kind: "ready_to_share",
          action: "whatsapp",
          destination: "story",
          result,
          deepLink: null,
        });
        return;
      }
    }

    triggerBlobDownload(result.blob, result.file.name);
    window.open(buildWhatsAppShareUrl(caption), "_blank", "noopener,noreferrer");
    toast.success("Mídia baixada! Anexe no WhatsApp.");
  };

  const handleAction = (action: ShareAction) => {
    if (exportingAction) return;
    const targetFormat: ShareAspectRatio =
      action === "story" ? "story" : action === "feed" ? "portrait" : format;

    const readyResult = getReadyExportSync(targetFormat);
    if (readyResult) {
      setExportingAction(action);
      void dispatchReadyShare(action, readyResult)
        .catch((error) => {
          toast.error(error instanceof Error ? error.message : "Erro ao compartilhar.");
        })
        .finally(() => {
          setExportingAction(null);
        });
      return;
    }

    setExportingAction(action);
    setVideoProgress(0);
    void (async () => {
      try {
        const result = await generateExportAsync(targetFormat);
        const destination: InstagramDestination = action === "feed" ? "feed" : "story";

        if (action === "download") {
          triggerBlobDownload(result.blob, result.file.name);
          toast.success(result.isVideo ? "Vídeo salvo!" : "Foto salva!");
          return;
        }

        if (result.isVideo) {
          if ((action === "story" || action === "feed") && result.mimeType === "video/webm") {
            setHandoff({
              kind: "webm_notice",
              action,
              destination,
              result,
              deepLink: null,
            });
            return;
          }

          if (detectMobilePlatform() === "desktop" && (action === "story" || action === "feed")) {
            await dispatchReadyShare(action, result);
            return;
          }

          setHandoff({
            kind: "ready_to_share",
            action,
            destination,
            result,
            deepLink: null,
          });
          return;
        }

        await dispatchReadyShare(action, result);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao compartilhar.");
      } finally {
        setExportingAction(null);
        setVideoProgress(0);
      }
    })();
  };

  const handleCopyHandoffPhoto = () => {
    if (!handoff || handoff.result.isVideo) return;
    void copyImageFileToClipboard(handoff.result.file).then((ok) => {
      if (ok) {
        setCopiedFeedback(true);
        toast.success("Foto copiada! No Story, toque na tela e cole.");
      } else {
        toast.error("Não foi possível copiar neste navegador. Use Salvar em Fotos.");
      }
    });
  };

  const handleSaveToPhotosAgain = () => {
    if (!handoff) return;
    void shareFileOnlyNatively(handoff.result.file).then((outcome) => {
      if (outcome === "shared") {
        setHandoff((prev) => (prev ? { ...prev, savedHint: true } : null));
      } else if (outcome === "unsupported") {
        setHandoff((prev) => (prev ? { ...prev, kind: "ios_manual" } : null));
      }
    });
  };

  const handleRetryReadyShare = () => {
    if (!handoff || exportingAction) return;
    const { action, result } = handoff;
    setExportingAction(action);
    void dispatchReadyShare(action, result)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Erro ao compartilhar.");
      })
      .finally(() => {
        setExportingAction(null);
      });
  };

  const disabled = loadingAssets || Boolean(assetError) || Boolean(exportingAction);
  const highlightFeed = !isNormalPhoto && format === "portrait";
  const highlightStory = !highlightFeed;
  const handoffCanShareNative = Boolean(handoff && canShareFileNatively(handoff.result.file));
  const handoffIsWebLink = Boolean(handoff?.deepLink?.startsWith("https://"));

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
            ) : !showCanvas && preparedPreviewUrl ? (
              <img
                src={preparedPreviewUrl}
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

          {!isNormalPhoto ? (
            <div className="space-y-2.5">
              <div className="grid gap-3 grid-cols-2">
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
                          onClick={() => selectFormat(item.id)}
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
                      onClick={() => selectMediaMode("photo")}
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
                      disabled={!videoSupported}
                      onClick={() => selectMediaMode("video")}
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
              </div>

              {mediaMode === "video" && videoInfo && !videoInfo.instagramCompatible && (
                <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                  Este navegador grava vídeo em WebM, que o Instagram não aceita nos Stories. Para postar direto, use o modo Foto.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
              {hasBrandFrames
                ? "Foto original sem cortes. Escolha uma moldura acima para gerar a versão 9:16 ou vídeo animado."
                : "Foto original pronta para compartilhar nos Stories, Feed ou WhatsApp."}
            </p>
          )}

          {exportingAction && mediaMode === "video" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]" style={{ color: theme.inkMuted }}>
                <span>Gerando vídeo ({Math.round(resolveVideoDurationMs(profile.animationDurationMs) / 1000)}s)...</span>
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

      {handoff && (
        <div
          className="px-4 py-3 sm:px-6 border-t space-y-2.5"
          style={{ borderColor: theme.border, backgroundColor: theme.accentSoft }}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs leading-relaxed font-medium" style={{ color: theme.ink }}>
              {handoff.kind === "ready_to_share" &&
                (handoff.result.isVideo
                  ? "Vídeo pronto! Toque abaixo para abrir o compartilhamento."
                  : "Foto pronta! Toque abaixo para abrir o compartilhamento.")}
              {handoff.kind === "ios_guide" &&
                (handoff.savedHint
                  ? handoff.destination === "story"
                    ? "Se salvou em Fotos, toque abaixo para abrir os Stories do Instagram."
                    : "Se salvou em Fotos, toque abaixo para abrir o Instagram."
                  : handoff.destination === "story"
                    ? "No iPhone, toque em Salvar em Fotos (ou Copiar foto) e depois abra os Stories do Instagram."
                    : "No iPhone, salve em Fotos e depois abra o Instagram para postar.")}
              {handoff.kind === "ios_manual" &&
                (handoff.result.isVideo
                  ? "Baixe o vídeo abaixo e abra o Instagram para selecionar da galeria."
                  : handoff.destination === "story"
                    ? "Segure a imagem acima para Salvar em Fotos (ou copie abaixo) e abra os Stories do Instagram."
                    : "Segure a imagem acima para Salvar em Fotos e abra o Instagram.")}
              {handoff.kind === "android_fallback" &&
                (handoff.destination === "story"
                  ? "Mídia salva na galeria! Abra os Stories do Instagram e selecione o arquivo mais recente."
                  : "Mídia salva na galeria! Abra o Instagram para criar seu post.")}
              {handoff.kind === "desktop_guide" &&
                (handoff.destination === "story"
                  ? "Arquivo salvo! O Instagram só permite publicar Stories pelo celular — envie a mídia pro seu aparelho."
                  : "Arquivo salvo! Abra o Instagram para publicar no Feed.")}
              {handoff.kind === "webm_notice" &&
                "Este navegador grava vídeo em WebM, que o Instagram não aceita nos Stories. Use o modo Foto para compartilhar direto ou baixe o vídeo."}
            </p>
            <button
              type="button"
              onClick={clearHandoff}
              aria-label="Fechar aviso"
              className="inline-flex items-center justify-center h-6 w-6 rounded-full shrink-0 cursor-pointer transition-opacity hover:opacity-75"
              style={{ color: theme.inkMuted }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {handoff.kind === "ready_to_share" && (
              <>
                <button
                  type="button"
                  onClick={handleRetryReadyShare}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
                  style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>
                    {handoff.action === "story"
                      ? "Compartilhar no Story"
                      : handoff.action === "feed"
                        ? "Compartilhar no Feed"
                        : "Compartilhar agora"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(handoff.result.blob, handoff.result.file.name)}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
                  style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar</span>
                </button>
              </>
            )}

            {(handoff.kind === "ios_guide" ||
              handoff.kind === "ios_manual" ||
              handoff.kind === "android_fallback") &&
              handoff.deepLink && (
                <a
                  href={handoff.deepLink}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
                  style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                >
                  <Instagram className="h-3.5 w-3.5" />
                  <span>
                    {handoff.destination === "story" ? "Abrir Stories do Instagram" : "Abrir Instagram"}
                  </span>
                </a>
              )}

            {handoff.kind === "ios_guide" && handoffCanShareNative && (
              <button
                type="button"
                onClick={handleSaveToPhotosAgain}
                className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{handoff.result.isVideo ? "Salvar vídeo em Fotos" : "Salvar em Fotos"}</span>
              </button>
            )}

            {handoff.kind === "ios_manual" && handoff.result.isVideo && (
              <button
                type="button"
                onClick={() => triggerBlobDownload(handoff.result.blob, handoff.result.file.name)}
                className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
              >
                <Download className="h-3.5 w-3.5" />
                <span>Baixar vídeo</span>
              </button>
            )}

            {handoff.kind === "desktop_guide" && handoff.deepLink && (
              <a
                href={handoff.deepLink}
                target={handoffIsWebLink ? "_blank" : undefined}
                rel={handoffIsWebLink ? "noopener noreferrer" : undefined}
                className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Abrir Instagram</span>
              </a>
            )}

            {(handoff.kind === "ios_guide" ||
              handoff.kind === "ios_manual" ||
              handoff.kind === "desktop_guide") &&
              !handoff.result.isVideo &&
              canCopyImage && (
                <button
                  type="button"
                  onClick={handleCopyHandoffPhoto}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
                  style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                >
                  {copiedFeedback ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedFeedback ? "Copiada" : "Copiar foto"}</span>
                </button>
              )}

            {handoff.kind === "webm_notice" && (
              <>
                <button
                  type="button"
                  onClick={() => selectMediaMode("photo")}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${theme.buttonRadiusClass}`}
                  style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Usar modo Foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(handoff.result.blob, handoff.result.file.name)}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 border text-xs font-medium cursor-pointer transition-opacity hover:opacity-85 ${theme.buttonRadiusClass}`}
                  style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg, color: theme.ink }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar vídeo</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div
        className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 px-4 py-3 sm:px-6 border-t"
        style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => handleAction("download")}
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
            onClick={() => handleAction("whatsapp")}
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
            onClick={() => handleAction("feed")}
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-90 ${theme.buttonRadiusClass} ${
              highlightFeed ? "" : "border"
            }`}
            style={
              highlightFeed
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
            onClick={() => handleAction("story")}
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 text-xs font-semibold cursor-pointer disabled:opacity-45 transition-opacity hover:opacity-90 ${theme.buttonRadiusClass} ${
              highlightStory ? "" : "border"
            }`}
            style={
              highlightStory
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
