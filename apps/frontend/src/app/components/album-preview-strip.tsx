import { useMemo, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { getPublicEventImageUrl, PublicEvent } from "@/lib/tenant-api";
import { ClientThemeConfig } from "@/themes/types";

interface AlbumPreviewStripProps {
  event: PublicEvent;
  theme: ClientThemeConfig;
}

function PreviewTile({
  src,
  alt,
  border,
  mutedBg,
  eager,
  onError,
}: {
  src: string;
  alt: string;
  border: string;
  mutedBg: string;
  eager: boolean;
  onError: () => void;
}) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className="relative h-24 sm:h-28 w-32 sm:w-40 shrink-0 overflow-hidden rounded-xl border select-none"
      style={{ borderColor: border, backgroundColor: mutedBg }}
    >
      {!loaded && (
        <div
          className="absolute inset-0 animate-pulse"
          style={{ backgroundColor: mutedBg }}
        />
      )}
      <img
        src={src}
        alt={alt}
        draggable={false}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={onError}
        className={`h-full w-full object-cover transition-all duration-500 hover:scale-105 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}

export function AlbumPreviewStrip({ event, theme }: AlbumPreviewStripProps) {
  const prefersReducedMotion = useReducedMotion();
  const [failedIds, setFailedIds] = useState<Record<string, true>>({});

  const visibleIds = useMemo(
    () => (event.preview_file_ids ?? []).filter((id) => !failedIds[id]),
    [event.preview_file_ids, failedIds]
  );

  if (visibleIds.length === 0) {
    return null;
  }

  const animateMarquee = !prefersReducedMotion && visibleIds.length >= 4;
  const durationSeconds = Math.max(26, visibleIds.length * 3.6);
  const markFailed = (fileId: string) => {
    setFailedIds((prev) => (prev[fileId] ? prev : { ...prev, [fileId]: true }));
  };

  return (
    <div
      className="border-b py-3.5 sm:py-4"
      style={{ borderColor: theme.border, backgroundColor: `${theme.canvasBg}40` }}
      aria-label={`Prévia de ${event.name}`}
    >
      {animateMarquee ? (
        <div className="fm-marquee-wrap overflow-hidden">
          <div
            className="fm-marquee-track"
            style={{ animationDuration: `${durationSeconds}s` }}
          >
            {[0, 1].map((pass) => (
              <div
                key={pass}
                aria-hidden={pass === 1}
                className="flex items-center gap-2.5 sm:gap-3 pr-2.5 sm:pr-3"
              >
                {visibleIds.map((fileId, index) => (
                  <PreviewTile
                    key={`${pass}-${fileId}`}
                    src={getPublicEventImageUrl(event.id, fileId, "thumb")}
                    alt={pass === 0 ? `Prévia ${index + 1} de ${event.name}` : ""}
                    border={theme.border}
                    mutedBg={theme.surfaceMutedBg}
                    eager={pass === 0 && index < 6}
                    onError={() => markFailed(fileId)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar px-4 sm:px-7">
          {visibleIds.map((fileId, index) => (
            <PreviewTile
              key={fileId}
              src={getPublicEventImageUrl(event.id, fileId, "thumb")}
              alt={`Prévia ${index + 1} de ${event.name}`}
              border={theme.border}
              mutedBg={theme.surfaceMutedBg}
              eager={index < 6}
              onError={() => markFailed(fileId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}