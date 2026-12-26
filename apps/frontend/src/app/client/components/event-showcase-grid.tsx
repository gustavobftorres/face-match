import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Calendar, Images, ShoppingBag } from "lucide-react";
import {
  formatBrl,
  getPublicEventImageUrl,
  PublicEvent,
  Tenant,
} from "@/lib/tenant-api";
import { withAlpha } from "@/lib/brand-colors";
import { ClientLogo } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";

const FIRST_PREVIEW_SWAP_MS = 650;
const NEXT_PREVIEW_SWAP_MS = 1150;

interface EventShowcaseGridProps {
  events: PublicEvent[];
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  isLoading: boolean;
  showModeBadge?: boolean;
}

function formatEventDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(parsed)
    .replace(/\./g, "");
}

function EventShowcaseCard({
  eventItem,
  tenant,
  theme,
  showModeBadge,
}: {
  eventItem: PublicEvent;
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  showModeBadge: boolean;
}) {
  const previewIds = useMemo(
    () => eventItem.preview_file_ids ?? [],
    [eventItem.preview_file_ids],
  );
  const [failedIds, setFailedIds] = useState<Record<string, true>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [previousId, setPreviousId] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const loadedIdsRef = useRef<Set<string>>(new Set());
  const hoverStepRef = useRef(0);

  const validIds = useMemo(
    () => previewIds.filter((id) => !failedIds[id]),
    [previewIds, failedIds],
  );

  const safeIndex = validIds.length > 0 ? activeIndex % validIds.length : 0;
  const activePreviewId = validIds.length > 0 ? validIds[safeIndex] : null;
  const underlayId =
    previousId && previousId !== activePreviewId && !failedIds[previousId]
      ? previousId
      : null;

  useEffect(() => {
    if (!isHovered || validIds.length <= 1 || !activePreviewId) return;

    let cancelled = false;
    let timerDone = false;
    let imageReady = false;

    const nextIndex = (safeIndex + 1) % validIds.length;
    const nextId = validIds[nextIndex];
    const nextUrl = getPublicEventImageUrl(eventItem.id, nextId, "thumb");
    const delayMs = hoverStepRef.current === 0 ? FIRST_PREVIEW_SWAP_MS : NEXT_PREVIEW_SWAP_MS;

    const commitAdvance = () => {
      if (cancelled || !timerDone || !imageReady) return;
      hoverStepRef.current += 1;
      setPreviousId(activePreviewId);
      setActiveIndex(nextIndex);

      if (validIds.length > 2) {
        const upcomingId = validIds[(nextIndex + 1) % validIds.length];
        if (!loadedIdsRef.current.has(upcomingId)) {
          const warmer = new Image();
          warmer.decoding = "async";
          warmer.onload = () => {
            loadedIdsRef.current.add(upcomingId);
          };
          warmer.src = getPublicEventImageUrl(eventItem.id, upcomingId, "thumb");
        }
      }
    };

    if (loadedIdsRef.current.has(nextId)) {
      imageReady = true;
    } else {
      const preloader = new Image();
      preloader.decoding = "async";
      preloader.onload = () => {
        loadedIdsRef.current.add(nextId);
        if (cancelled) return;
        imageReady = true;
        commitAdvance();
      };
      preloader.onerror = () => {
        if (cancelled) return;
        setFailedIds((prev) => (prev[nextId] ? prev : { ...prev, [nextId]: true }));
      };
      preloader.src = nextUrl;
    }

    const timer = window.setTimeout(() => {
      timerDone = true;
      commitAdvance();
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activePreviewId, eventItem.id, isHovered, safeIndex, validIds]);

  const handleMouseEnter = () => {
    hoverStepRef.current = 0;
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    hoverStepRef.current = 0;
    if (safeIndex !== 0 && activePreviewId) {
      setPreviousId(activePreviewId);
      setActiveIndex(0);
    }
  };

  const isPaid = eventItem.delivery_mode === "paid";
  const isIndexing = eventItem.index_status === "indexing";
  const dateLabel = formatEventDate(eventItem.indexed_at || eventItem.created_at);
  const photoLabel =
    eventItem.photo_count === 1
      ? "1 foto"
      : `${eventItem.photo_count.toLocaleString("pt-BR")} fotos`;

  const arrowStyle = {
    "--arrow-bg": withAlpha(theme.surfaceBg, 0.9),
    "--arrow-fg": theme.inkMuted,
    "--arrow-hover-bg": theme.ink,
    "--arrow-hover-fg": theme.surfaceBg,
    borderColor: withAlpha(theme.ink, 0.08),
  } as CSSProperties;

  return (
    <Link
      to={`/eventos/${eventItem.slug}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group relative flex flex-col overflow-hidden border shadow-[0_8px_24px_-18px_rgba(15,17,21,0.16)] hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-150 ${theme.cardRadiusClass}`}
      style={{
        borderColor: theme.border,
        backgroundColor: theme.surfaceBg,
      }}
    >
      <div
        className="relative h-44 sm:h-48 w-full overflow-hidden border-b"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.surfaceMutedBg,
        }}
      >
        {activePreviewId ? (
          <>
            {!coverLoaded && !underlayId && (
              <div
                className="absolute inset-0 animate-pulse"
                style={{ backgroundColor: theme.surfaceMutedBg }}
              />
            )}
            <div className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.04]">
              {underlayId && (
                <img
                  src={getPublicEventImageUrl(eventItem.id, underlayId, "thumb")}
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <img
                key={activePreviewId}
                src={getPublicEventImageUrl(eventItem.id, activePreviewId, "thumb")}
                alt={`Capa de ${eventItem.name}`}
                loading={underlayId ? "eager" : "lazy"}
                decoding="async"
                draggable={false}
                onLoad={() => {
                  loadedIdsRef.current.add(activePreviewId);
                  setCoverLoaded(true);
                }}
                onError={() => {
                  setFailedIds((prev) =>
                    prev[activePreviewId] ? prev : { ...prev, [activePreviewId]: true },
                  );
                }}
                className={`absolute inset-0 h-full w-full object-cover ${
                  underlayId
                    ? "fm-cover-fade"
                    : `transition-opacity duration-300 ${coverLoaded ? "opacity-100" : "opacity-0"}`
                }`}
              />
            </div>

            {validIds.length > 1 && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/50 via-black/15 to-transparent px-3 pt-6 pb-2.5 transition-opacity duration-200 ${
                  isHovered ? "opacity-100" : "opacity-0"
                }`}
              >
                <div className="flex items-center gap-1">
                  {validIds.map((id, idx) => (
                    <span
                      key={id}
                      className={`h-[3px] flex-1 rounded-full transition-colors duration-200 ${
                        idx === safeIndex ? "bg-white" : "bg-white/35"
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-2.5"
            style={{
              backgroundColor: theme.canvasBg,
              backgroundImage: `radial-gradient(${withAlpha(theme.ink, 0.08)} 1px, transparent 1px)`,
              backgroundSize: "18px 18px",
            }}
          >
            <div className="transition-transform duration-200 group-hover:scale-[1.05]">
              <ClientLogo
                slug={tenant?.slug || theme.key}
                logoUrl={tenant?.branding.logo_url}
                name={tenant?.name}
                size={60}
              />
            </div>
          </div>
        )}

        {isIndexing ? (
          <span
            className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm"
            style={{
              borderColor: withAlpha(theme.ink, 0.1),
              backgroundColor: withAlpha(theme.surfaceBg, 0.92),
              color: theme.ink,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: theme.primary }}
            />
            Processando
          </span>
        ) : isPaid && eventItem.price_per_photo_cents ? (
          <span
            className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm"
            style={{
              borderColor: withAlpha(theme.ink, 0.1),
              backgroundColor: withAlpha(theme.surfaceBg, 0.92),
              color: theme.ink,
            }}
          >
            <ShoppingBag className="h-2.5 w-2.5" style={{ color: theme.primary }} />
            {formatBrl(eventItem.price_per_photo_cents)} / foto
          </span>
        ) : showModeBadge ? (
          <span
            className="absolute top-3 left-3 inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm"
            style={{
              borderColor: withAlpha(theme.ink, 0.1),
              backgroundColor: withAlpha(theme.surfaceBg, 0.92),
              color: theme.inkMuted,
            }}
          >
            Gratuito
          </span>
        ) : null}

        <span
          className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-sm bg-[var(--arrow-bg)] text-[var(--arrow-fg)] group-hover:bg-[var(--arrow-hover-bg)] group-hover:text-[var(--arrow-hover-fg)] transition-colors"
          style={arrowStyle}
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-1">
          <h3
            className="text-base font-semibold tracking-[-0.02em] leading-snug line-clamp-2"
            style={{ color: theme.ink }}
          >
            {eventItem.name}
          </h3>
          {eventItem.description && (
            <p
              className="text-xs leading-relaxed line-clamp-2"
              style={{ color: theme.inkMuted }}
            >
              {eventItem.description}
            </p>
          )}
        </div>

        <div
          className="pt-3 border-t flex items-center justify-between gap-2 text-xs"
          style={{ borderColor: theme.border }}
        >
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              theme.isMonoMeta ? "font-mono" : ""
            }`}
            style={{ color: theme.ink }}
          >
            <Images className="h-3.5 w-3.5 shrink-0" style={{ color: theme.primary }} />
            <span>{photoLabel}</span>
          </span>

          {dateLabel ? (
            <span
              className={`inline-flex items-center gap-1 truncate ${
                theme.isMonoMeta ? "font-mono text-[11px]" : ""
              }`}
              style={{ color: theme.inkMuted }}
            >
              <Calendar className="h-3 w-3 shrink-0" />
              <span>{dateLabel}</span>
            </span>
          ) : (
            <span
              className={`text-[11px] font-medium ${theme.isMonoMeta ? "font-mono" : ""}`}
              style={{ color: theme.inkMuted }}
            >
              Abrir álbum
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function EventShowcaseGrid({
  events,
  tenant,
  theme,
  isLoading,
  showModeBadge = false,
}: EventShowcaseGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className={`overflow-hidden border animate-pulse ${theme.cardRadiusClass}`}
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <div className="h-44 sm:h-48 w-full" style={{ backgroundColor: theme.surfaceMutedBg }} />
            <div className="p-4 sm:p-5 space-y-3">
              <div className="h-4 w-2/3 rounded-md" style={{ backgroundColor: theme.surfaceMutedBg }} />
              <div className="h-3 w-1/2 rounded-md" style={{ backgroundColor: theme.surfaceMutedBg }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
      {events.map((eventItem) => (
        <EventShowcaseCard
          key={eventItem.id}
          eventItem={eventItem}
          tenant={tenant}
          theme={theme}
          showModeBadge={showModeBadge}
        />
      ))}
    </div>
  );
}
