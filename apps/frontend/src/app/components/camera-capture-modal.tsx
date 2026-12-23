import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, Loader2, RefreshCw, RotateCcw, X } from "lucide-react";
import { ClientThemeConfig } from "@/themes/types";

interface CameraCaptureModalProps {
  open: boolean;
  theme: ClientThemeConfig;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallbackToGallery: () => void;
}

interface CapturedSelfie {
  file: File;
  url: string;
}

function describeCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      return "Permissão de câmera negada. Libere o acesso à câmera no navegador e tente novamente.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "Nenhuma câmera encontrada neste computador.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "A câmera já está em uso por outro aplicativo.";
    }
    if (error.name === "OverconstrainedError") {
      return "Não foi possível iniciar a câmera selecionada.";
    }
  }
  return "Não foi possível abrir a câmera agora.";
}

function CameraCaptureDialog({
  theme,
  onClose,
  onCapture,
  onFallbackToGallery,
}: Omit<CameraCaptureModalProps, "open">) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<"starting" | "ready" | "error">("starting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [captured, setCaptured] = useState<CapturedSelfie | null>(null);

  const stopStream = useCallback(() => {
    const active = streamRef.current;
    if (active) {
      for (const track of active.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        stopStream();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, stopStream]);

  useEffect(() => {
    return () => {
      if (captured) {
        URL.revokeObjectURL(captured.url);
      }
    };
  }, [captured]);

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      stopStream();
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setErrorMessage("Seu navegador não liberou acesso à câmera neste endereço.");
          setStatus("error");
        }
        return;
      }

      const videoConstraints: MediaTrackConstraints = selectedDeviceId
        ? {
            deviceId: { exact: selectedDeviceId },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          }
        : {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 960 },
          };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = stream;
        const currentTrack = stream.getVideoTracks()[0];
        const currentId = currentTrack?.getSettings().deviceId ?? null;
        setActiveDeviceId(currentId);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (navigator.mediaDevices.enumerateDevices) {
          const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          if (!cancelled) {
            setVideoDevices(allDevices.filter((device) => device.kind === "videoinput"));
          }
        }

        if (!cancelled) {
          setErrorMessage(null);
          setStatus("ready");
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(describeCameraError(error));
          setStatus("error");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [selectedDeviceId, attempt, stopStream]);

  const handleClose = () => {
    stopStream();
    onClose();
  };

  const handleRetry = () => {
    setErrorMessage(null);
    setStatus("starting");
    setAttempt((prev) => prev + 1);
  };

  const handleSwitchCamera = () => {
    if (videoDevices.length < 2) return;
    const currentId = selectedDeviceId ?? activeDeviceId;
    const currentIndex = videoDevices.findIndex((device) => device.deviceId === currentId);
    const nextDevice = videoDevices[(currentIndex + 1) % videoDevices.length];
    if (!nextDevice) return;
    setCaptured(null);
    setErrorMessage(null);
    setStatus("starting");
    setSelectedDeviceId(nextDevice.deviceId);
  };

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `selfie-camera-${Date.now()}.jpg`, { type: "image/jpeg" });
        const url = URL.createObjectURL(file);
        setCaptured({ file, url });
      },
      "image/jpeg",
      0.92
    );
  };

  const handleConfirm = () => {
    if (!captured) return;
    const file = captured.file;
    stopStream();
    onCapture(file);
    onClose();
  };

  const handleFallbackGallery = () => {
    stopStream();
    onClose();
    onFallbackToGallery();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tirar selfie com a câmera"
        className={`relative w-full max-w-xl flex flex-col overflow-hidden border shadow-2xl ${theme.cardRadiusClass}`}
        style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="h-4 w-4 shrink-0" style={{ color: theme.primary }} />
            <span className="text-sm font-medium truncate" style={{ color: theme.ink }}>
              Tirar selfie
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar câmera"
            className={`inline-flex h-9 w-9 items-center justify-center border transition-opacity hover:opacity-75 cursor-pointer ${theme.buttonRadiusClass}`}
            style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5" style={{ backgroundColor: theme.canvasBg }}>
          <div className="relative aspect-[4/3] w-full max-h-[60vh] overflow-hidden rounded-xl bg-black flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover -scale-x-100 ${status === "ready" ? "opacity-100" : "opacity-0"}`}
            />

            {status === "ready" && !captured && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[72%] aspect-[3/4] rounded-full border-2 border-dashed border-white/55 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
              </div>
            )}

            {captured && (
              <img
                src={captured.url}
                alt="Prévia da selfie"
                className="absolute inset-0 h-full w-full object-cover bg-black"
              />
            )}

            {status === "starting" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-white/85 px-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-xs">Abrindo câmera...</p>
              </div>
            )}

            {status === "error" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white px-6 text-center">
                <Camera className="h-8 w-8 opacity-60" />
                <p className="text-sm font-medium max-w-sm">{errorMessage}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                    style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Tentar novamente</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFallbackGallery}
                    className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-medium border border-white/25 bg-white/10 text-white hover:bg-white/20 cursor-pointer ${theme.buttonRadiusClass}`}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Escolher da galeria</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t"
          style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
        >
          {captured ? (
            <>
              <button
                type="button"
                onClick={() => setCaptured(null)}
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-medium border transition-opacity hover:opacity-80 cursor-pointer ${theme.buttonRadiusClass}`}
                style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Tirar outra</span>
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              >
                <Check className="h-3.5 w-3.5" />
                <span>Usar foto</span>
              </button>
            </>
          ) : (
            <>
              <div>
                {videoDevices.length > 1 && status === "ready" ? (
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className={`inline-flex items-center justify-center gap-1.5 h-10 px-3.5 text-xs font-medium border transition-opacity hover:opacity-80 cursor-pointer ${theme.buttonRadiusClass}`}
                    style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Trocar câmera</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleClose}
                    className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-medium border transition-opacity hover:opacity-80 cursor-pointer ${theme.buttonRadiusClass}`}
                    style={{ borderColor: theme.border, backgroundColor: theme.canvasBg, color: theme.ink }}
                  >
                    <span>Cancelar</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleSnap}
                disabled={status !== "ready"}
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${theme.buttonRadiusClass}`}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Tirar foto</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function CameraCaptureModal(props: CameraCaptureModalProps) {
  if (!props.open) return null;
  return (
    <CameraCaptureDialog
      theme={props.theme}
      onClose={props.onClose}
      onCapture={props.onCapture}
      onFallbackToGallery={props.onFallbackToGallery}
    />
  );
}
