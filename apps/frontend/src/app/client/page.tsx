import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Images, Search, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  calculateCartPricing,
  formatBrl,
  getPublicEventImageUrl,
  getTenant,
  groupSearchResults,
  listPublicEvents,
  PublicEvent,
  searchPublicEventFaces,
  Tenant,
} from "@/lib/tenant-api";
import { resizeImageForUpload } from "@/lib/image-upload";
import { FaceSearchMatch, SearchResponse } from "@/lib/types";
import { inferClientSlugFromHost } from "@/lib/host";
import {
  EventDeliveryFilter,
  filterPublicEvents,
  resolveEventSelection,
} from "@/lib/event-selection";
import { resolveClientTheme, resolveThemeByKey } from "@/themes/registry";
import { fadeInUp } from "@/lib/animations";
import { AlbumPreviewStrip } from "@/app/components/album-preview-strip";
import { CameraCaptureModal } from "@/app/components/camera-capture-modal";
import { SelfieUploader } from "@/app/components/selfie-uploader";
import { SearchResultsPanel } from "@/app/components/search-results-panel";
import { ImageDetailModal, ImageModalMode } from "@/app/components/image-detail-modal";
import { CartCheckoutModal } from "@/app/components/cart-checkout-modal";
import { resolveShareBrandProfile } from "@/lib/share-studio/registry";
import { detectMobilePlatform } from "@/lib/share-studio/export";
import { ClientShell } from "./components/client-shell";
import { ClientHero } from "./components/client-hero";
import { AlbumNotice } from "./components/album-notice";
import { EventShowcaseGrid } from "./components/event-showcase-grid";

const MAX_SELFIES = 3;

const DELIVERY_FILTER_OPTIONS: { value: EventDeliveryFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "free", label: "Gratuitos" },
  { value: "paid", label: "Com compra" },
];

function readSavedGrants(eventId: string): Record<string, string> {
  if (typeof sessionStorage === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(`fm_grants:${eventId}`);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export default function ClientHubPage() {
  const { eventSlug } = useParams();
  const prefersReducedMotion = useReducedMotion();
  const studioRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [deliveryFilter, setDeliveryFilter] = useState<EventDeliveryFilter>("all");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResponse, setSearchResponse] = useState<SearchResponse | null>(null);
  const [activeModalImage, setActiveModalImage] = useState<FaceSearchMatch | null>(null);
  const [modalInitialMode, setModalInitialMode] = useState<ImageModalMode>("view");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<"missing" | "failed" | null>(null);
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [unlockedGrants, setUnlockedGrants] = useState<Record<string, string>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const preparedSelfies = useRef<Map<File, Promise<string | null>>>(new Map());
  const searchRequestRef = useRef(0);
  const previousEventIdRef = useRef<string | null>(null);

  const theme = useMemo(
    () => (tenant ? resolveClientTheme(tenant) : resolveThemeByKey(inferClientSlugFromHost())),
    [tenant]
  );

  const shareProfile = useMemo(() => resolveShareBrandProfile(tenant, theme), [tenant, theme]);

  const invalidateSearch = useCallback(() => {
    searchRequestRef.current += 1;
    setIsSearching(false);
    setSearchResponse(null);
    setActiveModalImage(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadClientSpace = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [tenantData, eventsData] = await Promise.all([getTenant(), listPublicEvents()]);
        if (cancelled) return;
        setTenant(tenantData);
        setEvents(eventsData.events);
      } catch (error) {
        if (cancelled) return;
        setLoadError(error instanceof ApiError && error.status === 404 ? "missing" : "failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadClientSpace();
    return () => {
      cancelled = true;
    };
  }, []);

  const eventSelection = useMemo(() => {
    if (!eventSlug) {
      return { event: null, linkedEventUnavailable: false };
    }
    return resolveEventSelection(events, eventSlug);
  }, [events, eventSlug]);

  const selectedEvent = eventSelection.event;
  const linkedEventUnavailable = eventSelection.linkedEventUnavailable;

  useEffect(() => {
    const nextId = selectedEvent?.id ?? null;
    if (previousEventIdRef.current !== nextId) {
      previousEventIdRef.current = nextId;
      invalidateSearch();
      setCartIds([]);
      setUnlockedGrants(nextId ? readSavedGrants(nextId) : {});
    }
  }, [selectedEvent?.id, invalidateSearch]);

  useEffect(() => {
    if (!tenant) return;
    document.title = selectedEvent ? `${selectedEvent.name} · ${tenant.name} · euaki` : `${tenant.name} · euaki`;
  }, [tenant, selectedEvent]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [eventSlug]);

  const hasMixedDeliveryModes = useMemo(() => {
    const hasFree = events.some((item) => (item.delivery_mode ?? "free") === "free");
    const hasPaid = events.some((item) => item.delivery_mode === "paid");
    return hasFree && hasPaid;
  }, [events]);

  const filteredEvents = useMemo(
    () => filterPublicEvents(events, searchQuery, deliveryFilter),
    [events, searchQuery, deliveryFilter]
  );

  const quickTerms = useMemo(() => events.slice(0, 4).map((item) => item.name), [events]);

  const hasActiveFilters = Boolean(searchQuery.trim() || deliveryFilter !== "all");

  const clearFilters = () => {
    setSearchQuery("");
    setDeliveryFilter("all");
  };

  const scrollToStudio = () => {
    studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleOpenCamera = () => {
    if (selectedFiles.length >= MAX_SELFIES) {
      toast.info(`Você pode enviar até ${MAX_SELFIES} selfies por busca.`);
      scrollToStudio();
      return;
    }
    const isMobile = detectMobilePlatform() !== "desktop";
    const supportsLiveCamera =
      typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
    if (!isMobile && supportsLiveCamera) {
      setCameraOpen(true);
      return;
    }
    cameraInputRef.current?.click();
  };

  const handleAddFiles = (incoming: File[]) => {
    invalidateSearch();
    setSelectedFiles((prev) => {
      const room = Math.max(0, MAX_SELFIES - prev.length);
      const accepted = incoming.slice(0, room);
      if (incoming.length > room) {
        toast.info(`Você pode enviar até ${MAX_SELFIES} selfies por busca.`);
      }
      for (const file of accepted) {
        preparedSelfies.current.set(
          file,
          resizeImageForUpload(file).catch(() => null)
        );
      }
      return [...prev, ...accepted];
    });
    setTimeout(() => {
      studioRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 100);
  };

  const handleRemoveFile = (index: number) => {
    invalidateSearch();
    setSelectedFiles((prev) => {
      const removed = prev[index];
      if (removed) preparedSelfies.current.delete(removed);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSearch = async () => {
    if (!selectedEvent) {
      toast.error("Selecione um evento primeiro");
      return;
    }
    if (selectedFiles.length === 0) {
      toast.error("Envie uma selfie primeiro");
      return;
    }
    if (!consentAccepted) {
      toast.error("Confirme o consentimento LGPD antes de buscar.");
      return;
    }
    searchRequestRef.current += 1;
    const requestId = searchRequestRef.current;
    const isCurrent = () => searchRequestRef.current === requestId;
    setIsSearching(true);
    setSearchResponse(null);
    try {
      const encodedList = await Promise.all(
        selectedFiles.map((file) => preparedSelfies.current.get(file) ?? resizeImageForUpload(file).catch(() => null))
      );
      const validFaces = encodedList.filter((item): item is string => Boolean(item));
      if (validFaces.length !== selectedFiles.length) {
        throw new Error("Não foi possível ler uma das selfies. Escolha outra imagem.");
      }
      if (!isCurrent()) return;
      const result = await searchPublicEventFaces(selectedEvent.id, validFaces, 0.6, true);
      if (!isCurrent()) return;
      const normalized = groupSearchResults(result);
      setSearchResponse(normalized);
      if (normalized.matches.length > 0) {
        const count = normalized.matches.length;
        toast.success(count === 1 ? "1 foto encontrada" : `${count} fotos encontradas`);
      } else if (normalized.review.length > 0) {
        toast.info("Há fotos possíveis para conferir.");
      } else {
        toast.info("Nenhuma foto correspondente encontrada");
      }
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 120);
    } catch (error) {
      if (!isCurrent()) return;
      const message = error instanceof Error ? error.message : "Erro ao buscar fotos";
      toast.error(message);
    } finally {
      if (isCurrent()) setIsSearching(false);
    }
  };

  const resultsEventId = searchResponse?.folder_id ?? null;
  const isPaidEvent = selectedEvent?.delivery_mode === "paid";
  const cartSet = useMemo(() => new Set(cartIds), [cartIds]);
  const unlockedSet = useMemo(() => new Set(Object.keys(unlockedGrants)), [unlockedGrants]);

  const toggleCart = useCallback(
    (fileId: string) => {
      if (unlockedGrants[fileId]) return;
      setCartIds((prev) => (prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]));
    },
    [unlockedGrants]
  );

  const handleUnlocked = useCallback(
    (fileIds: string[], grantToken: string) => {
      setUnlockedGrants((prev) => {
        const next = { ...prev };
        for (const fid of fileIds) {
          next[fid] = grantToken;
        }
        if (selectedEvent?.id && typeof sessionStorage !== "undefined") {
          try {
            sessionStorage.setItem(`fm_grants:${selectedEvent.id}`, JSON.stringify(next));
          } catch {
            return next;
          }
        }
        return next;
      });
      setCartIds((prev) => prev.filter((id) => !fileIds.includes(id)));
    },
    [selectedEvent?.id]
  );

  const allMatchesById = useMemo(() => {
    const map = new Map<string, FaceSearchMatch>();
    for (const item of searchResponse?.matches || []) map.set(item.file_id, item);
    for (const item of searchResponse?.review || []) map.set(item.file_id, item);
    return map;
  }, [searchResponse]);

  const selectedCartMatches = useMemo(
    () => cartIds.map((id) => allMatchesById.get(id)).filter((item): item is FaceSearchMatch => Boolean(item)),
    [cartIds, allMatchesById]
  );

  const cartSummary = useMemo(
    () =>
      calculateCartPricing(
        selectedCartMatches.length,
        selectedEvent?.price_per_photo_cents || 0,
        selectedEvent?.bundle_pricing || []
      ),
    [selectedCartMatches.length, selectedEvent?.price_per_photo_cents, selectedEvent?.bundle_pricing]
  );

  const imageUrlBuilder = useCallback(
    (fileId: string, variant: "thumb" | "preview" | "full" = "thumb", download = false) => {
      if (!resultsEventId) return "";
      const grant = variant === "full" ? unlockedGrants[fileId] : undefined;
      return getPublicEventImageUrl(resultsEventId, fileId, variant, download, grant);
    },
    [resultsEventId, unlockedGrants]
  );

  const isEventView = Boolean(eventSlug);
  const showAlbums = !loadError && events.length > 0;

  return (
    <ClientShell tenant={tenant} theme={theme}>
      {loading ? (
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12">
          <p role="status" className="sr-only">
            Carregando álbuns…
          </p>
          <EventShowcaseGrid events={[]} tenant={tenant} theme={theme} isLoading />
        </section>
      ) : !showAlbums ? (
        <AlbumNotice
          tenant={tenant}
          theme={theme}
          reason={loadError ?? (linkedEventUnavailable ? "unavailable" : "empty")}
        />
      ) : !isEventView ? (
        <>
          <ClientHero
            tenant={tenant}
            theme={theme}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            quickTerms={quickTerms}
          />

          <section id="eventos" className="mx-auto max-w-6xl px-4 sm:px-6 pt-2 sm:pt-4 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2
                  className={`text-xs sm:text-sm font-semibold uppercase tracking-wider ${
                    theme.isMonoMeta ? "font-mono" : ""
                  }`}
                  style={{ color: theme.inkMuted }}
                >
                  Eventos disponíveis
                </h2>
                <span
                  className="inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceBg,
                    color: theme.inkMuted,
                  }}
                >
                  {filteredEvents.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasMixedDeliveryModes && (
                  <div className="inline-flex items-center gap-1.5" role="group" aria-label="Filtrar eventos">
                    {DELIVERY_FILTER_OPTIONS.map((option) => {
                      const active = deliveryFilter === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setDeliveryFilter(option.value)}
                          className="h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer"
                          style={{
                            borderColor: active ? theme.ink : theme.border,
                            backgroundColor: active ? theme.ink : theme.surfaceBg,
                            color: active ? theme.surfaceBg : theme.ink,
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-xs font-medium underline hover:opacity-80 cursor-pointer"
                    style={{ color: theme.inkMuted }}
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div
                className={`border p-10 text-center space-y-3 ${theme.cardRadiusClass}`}
                style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
              >
                <p className="text-sm font-medium" style={{ color: theme.ink }}>
                  Nenhum evento encontrado.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className={`inline-flex items-center h-9 px-4 border text-xs font-medium hover:opacity-85 cursor-pointer ${theme.buttonRadiusClass}`}
                    style={{
                      borderColor: theme.border,
                      backgroundColor: theme.canvasBg,
                      color: theme.ink,
                    }}
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : (
              <EventShowcaseGrid
                events={filteredEvents}
                tenant={tenant}
                theme={theme}
                isLoading={false}
                showModeBadge={hasMixedDeliveryModes}
              />
            )}
          </section>
        </>
      ) : linkedEventUnavailable || !selectedEvent ? (
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 sm:pt-10 space-y-6">
          <div
            role="status"
            className={`border p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${theme.cardRadiusClass}`}
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <div>
              <h1 className="text-lg font-semibold" style={{ color: theme.ink }}>
                Este evento não está disponível.
              </h1>
              <p className="mt-1 text-sm" style={{ color: theme.inkMuted }}>
                Ele pode ter sido encerrado ou removido. Escolha outro evento abaixo.
              </p>
            </div>
            <Link
              to="/"
              className={`inline-flex items-center justify-center gap-2 h-10 px-5 text-xs font-semibold shrink-0 hover:opacity-90 ${theme.buttonRadiusClass}`}
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Ver todos os eventos</span>
            </Link>
          </div>

          <EventShowcaseGrid
            events={events}
            tenant={tenant}
            theme={theme}
            isLoading={false}
            showModeBadge={hasMixedDeliveryModes}
          />
        </section>
      ) : (
        <section id="studio" ref={studioRef} className="mx-auto max-w-6xl px-3.5 sm:px-6 pt-6 sm:pt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium hover:opacity-75 transition-opacity"
              style={{ color: theme.inkMuted }}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Todos os eventos</span>
            </Link>

            {events.length > 1 && (
              <Link
                to="/"
                className={`inline-flex items-center gap-1.5 h-8 px-3.5 border text-xs font-medium hover:opacity-85 transition-opacity ${theme.buttonRadiusClass}`}
                style={{
                  borderColor: theme.border,
                  backgroundColor: theme.surfaceBg,
                  color: theme.ink,
                }}
              >
                <span>Trocar evento</span>
              </Link>
            )}
          </div>

          <motion.div
            variants={prefersReducedMotion ? undefined : fadeInUp}
            initial={prefersReducedMotion ? false : "hidden"}
            animate="visible"
            className={`${theme.cardRadiusClass} border shadow-[0_24px_70px_-30px_rgba(15,17,21,0.14)] overflow-hidden`}
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b px-4 py-4 sm:px-7 sm:py-5"
              style={{ borderColor: theme.border, backgroundColor: `${theme.canvasBg}BF` }}
            >
              <div className="min-w-0 space-y-1">
                <h1
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] truncate"
                  style={{ color: theme.ink }}
                >
                  {selectedEvent.name}
                </h1>
                {selectedEvent.description && (
                  <p className="text-xs sm:text-sm line-clamp-2" style={{ color: theme.inkMuted }}>
                    {selectedEvent.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                    theme.isMonoMeta ? "font-mono" : ""
                  }`}
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceBg,
                    color: theme.ink,
                  }}
                >
                  <Images className="h-3.5 w-3.5" style={{ color: theme.primary }} />
                  <span>{selectedEvent.photo_count.toLocaleString("pt-BR")} fotos</span>
                </span>

                {isPaidEvent && (
                  <div
                    className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium"
                    style={{
                      borderColor: theme.border,
                      backgroundColor: theme.surfaceBg,
                      color: theme.ink,
                    }}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" style={{ color: theme.primary }} />
                    <span>{formatBrl(selectedEvent.price_per_photo_cents || 0)} / foto</span>
                    {(selectedEvent.bundle_pricing?.length || 0) > 0 && (
                      <span style={{ color: theme.inkMuted }}>· pacotes com desconto</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <AlbumPreviewStrip key={selectedEvent.id} event={selectedEvent} theme={theme} />

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div
                className="lg:col-span-5 p-4 sm:p-7 border-b lg:border-b-0 lg:border-r flex flex-col justify-between gap-5"
                style={{ borderColor: theme.border, backgroundColor: `${theme.canvasBg}66` }}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-medium" style={{ color: theme.ink }}>
                      Sua selfie
                    </h2>
                    <span
                      className={`text-xs ${theme.isMonoMeta ? "font-mono" : ""}`}
                      style={{ color: theme.inkMuted }}
                    >
                      {selectedEvent.photo_count.toLocaleString("pt-BR")} fotos
                    </span>
                  </div>

                  <SelfieUploader
                    selectedFiles={selectedFiles}
                    onAddFiles={handleAddFiles}
                    onRemoveFile={handleRemoveFile}
                    isSearching={isSearching}
                    fileInputRef={fileInputRef}
                    cameraInputRef={cameraInputRef}
                    onOpenCamera={handleOpenCamera}
                    theme={theme}
                  />

                  <label
                    className="flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer"
                    style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
                  >
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                      <strong style={{ color: theme.ink }}>Consentimento LGPD:</strong> autorizo o uso temporário da
                      minha selfie apenas para localizar minhas fotos neste evento. A selfie não é armazenada.
                    </span>
                  </label>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleSearch()}
                    disabled={!selectedEvent || selectedFiles.length === 0 || !consentAccepted || isSearching}
                    className={`w-full h-12 px-6 inline-flex items-center justify-between text-sm font-medium transition-opacity disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${theme.buttonRadiusClass}`}
                    style={{
                      backgroundColor:
                        selectedEvent && selectedFiles.length > 0 && consentAccepted ? theme.primary : theme.ink,
                      color: theme.primaryText,
                    }}
                  >
                    {isSearching ? (
                      <span className="flex items-center justify-center w-full gap-2">
                        <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                        <span>Buscando...</span>
                      </span>
                    ) : (
                      <>
                        <span className="flex items-center gap-2">
                          <Search className="h-4 w-4" />
                          <span>
                            {selectedFiles.length > 1
                              ? `Buscar com ${selectedFiles.length} fotos`
                              : "Buscar fotos"}
                          </span>
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div
                ref={resultsRef}
                className="lg:col-span-7 p-4 sm:p-7 space-y-4"
                style={{ backgroundColor: theme.surfaceBg }}
              >
                {isPaidEvent && selectedCartMatches.length > 0 && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5"
                    style={{ borderColor: theme.primary, backgroundColor: theme.canvasBg }}
                  >
                    <div className="text-xs sm:text-sm">
                      <p className="font-semibold" style={{ color: theme.ink }}>
                        {selectedCartMatches.length}{" "}
                        {selectedCartMatches.length === 1 ? "foto selecionada" : "fotos selecionadas"} ·{" "}
                        {formatBrl(cartSummary.total)}
                      </p>
                      <p className="text-[11px]" style={{ color: theme.inkMuted }}>
                        Inclui taxa de serviço · liberação instantânea em alta sem marca d&apos;água
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCheckoutOpen(true)}
                      className={`inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium cursor-pointer ${theme.buttonRadiusClass}`}
                      style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>Finalizar Pix</span>
                    </button>
                  </div>
                )}

                <SearchResultsPanel
                  isSearching={isSearching}
                  searchResponse={searchResponse}
                  onOpenImage={(match) => {
                    setModalInitialMode("view");
                    setActiveModalImage(match);
                  }}
                  onShareImage={
                    shareProfile.enabled
                      ? (match) => {
                          setModalInitialMode("studio");
                          setActiveModalImage(match);
                        }
                      : undefined
                  }
                  imageUrlBuilder={imageUrlBuilder}
                  theme={theme}
                  isPaidEvent={isPaidEvent}
                  cartIds={cartSet}
                  unlockedIds={unlockedSet}
                  onToggleCart={toggleCart}
                />
              </div>
            </div>
          </motion.div>
        </section>
      )}

      <ImageDetailModal
        match={activeModalImage}
        eventId={resultsEventId}
        eventName={selectedEvent?.name}
        tenant={tenant}
        initialMode={modalInitialMode}
        onClose={() => setActiveModalImage(null)}
        imageUrlBuilder={imageUrlBuilder}
        theme={theme}
        isPaidEvent={isPaidEvent}
        inCart={Boolean(activeModalImage && cartSet.has(activeModalImage.file_id))}
        isUnlocked={Boolean(activeModalImage && unlockedSet.has(activeModalImage.file_id))}
        onToggleCart={toggleCart}
      />

      <CameraCaptureModal
        open={cameraOpen}
        theme={theme}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => handleAddFiles([file])}
        onFallbackToGallery={() => fileInputRef.current?.click()}
      />

      {selectedEvent && isPaidEvent && (
        <CartCheckoutModal
          open={checkoutOpen}
          eventId={selectedEvent.id}
          eventName={selectedEvent.name}
          unitPriceCents={selectedEvent.price_per_photo_cents || 0}
          bundlePricing={selectedEvent.bundle_pricing || []}
          selectedMatches={selectedCartMatches}
          theme={theme}
          onClose={() => setCheckoutOpen(false)}
          onUnlocked={handleUnlocked}
        />
      )}
    </ClientShell>
  );
}
