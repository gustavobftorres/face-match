import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Search } from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  getPublicEventImageUrl,
  groupSearchResults,
  getTenant,
  listPublicEvents,
  PublicEvent,
  searchPublicEventFaces,
  Tenant,
} from "@/lib/tenant-api";
import { resizeImageForUpload } from "@/lib/image-upload";
import { FaceSearchMatch, SearchResponse } from "@/lib/types";
import { inferClientSlugFromHost } from "@/lib/host";
import { resolveEventSelection } from "@/lib/event-selection";
import { resolveClientTheme, resolveThemeByKey } from "@/themes/registry";
import { fadeInUp } from "@/lib/animations";
import { SelfieUploader } from "@/app/components/selfie-uploader";
import { SearchResultsPanel } from "@/app/components/search-results-panel";
import { ImageDetailModal } from "@/app/components/image-detail-modal";
import { ClientShell } from "./components/client-shell";
import { ClientHero } from "./components/client-hero";
import { EventSelector } from "./components/event-selector";

export default function ClientHubPage() {
  const { eventSlug } = useParams();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const studioRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<PublicEvent | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResponse, setSearchResponse] = useState<SearchResponse | null>(null);
  const [activeModalImage, setActiveModalImage] = useState<FaceSearchMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [linkedEventUnavailable, setLinkedEventUnavailable] = useState(false);
  const preparedSelfie = useRef<Promise<string | null> | null>(null);
  const searchRequestRef = useRef(0);
  const selectedEventIdRef = useRef<string | null>(null);

  const theme = useMemo(
    () => (tenant ? resolveClientTheme(tenant) : resolveThemeByKey(inferClientSlugFromHost())),
    [tenant]
  );

  const invalidateSearch = useCallback(() => {
    searchRequestRef.current += 1;
    setIsSearching(false);
    setSearchResponse(null);
    setActiveModalImage(null);
  }, []);

  const selectEvent = useCallback(
    (eventItem: PublicEvent | null) => {
      const nextId = eventItem?.id ?? null;
      if (selectedEventIdRef.current !== nextId) {
        selectedEventIdRef.current = nextId;
        invalidateSearch();
      }
      setSelectedEvent(eventItem);
    },
    [invalidateSearch]
  );

  useEffect(() => {
    let cancelled = false;
    const loadClientSpace = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const [tenantData, eventsData] = await Promise.all([getTenant(), listPublicEvents()]);
        if (cancelled) return;
        setTenant(tenantData);
        document.title = `${tenantData.name} · Face Match`;
        setEvents(eventsData.events);
        const selection = resolveEventSelection(eventsData.events, eventSlug);
        setLinkedEventUnavailable(selection.linkedEventUnavailable);
        selectEvent(selection.event);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true);
        } else {
          toast.error("Não foi possível carregar este espaço.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadClientSpace();
    return () => {
      cancelled = true;
    };
  }, [eventSlug, selectEvent]);

  const scrollToStudio = () => {
    studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSelectEvent = (eventItem: PublicEvent) => {
    selectEvent(eventItem);
    setLinkedEventUnavailable(false);
    if (eventSlug && eventSlug !== eventItem.slug) {
      navigate(`/eventos/${eventItem.slug}`, { replace: true });
    }
  };

  const handleFilePicked = (file: File | null) => {
    invalidateSearch();
    preparedSelfie.current = file ? resizeImageForUpload(file).catch(() => null) : null;
    setSelectedFile(file);
    if (file) {
      setTimeout(() => {
        studioRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 100);
    }
  };

  const handleSearch = async () => {
    if (!selectedEvent) {
      toast.error("Selecione um evento primeiro");
      return;
    }
    if (!selectedFile) {
      toast.error("Envie uma selfie primeiro");
      return;
    }
    searchRequestRef.current += 1;
    const requestId = searchRequestRef.current;
    const isCurrent = () => searchRequestRef.current === requestId;
    setIsSearching(true);
    setSearchResponse(null);
    try {
      const resized = await preparedSelfie.current;
      if (!resized) throw new Error("Não foi possível ler a selfie. Escolha outra imagem.");
      if (!isCurrent()) return;
      const result = await searchPublicEventFaces(selectedEvent.id, resized);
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
  const imageUrlBuilder = useCallback(
    (fileId: string, variant: "thumb" | "preview" | "full" = "thumb", download = false) => {
      if (!resultsEventId) return "";
      return getPublicEventImageUrl(resultsEventId, fileId, variant, download);
    },
    [resultsEventId]
  );

  if (notFound) {
    return (
      <ClientShell tenant={null} theme={theme}>
        <section className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-3xl font-semibold">Cliente não encontrado</h1>
          <p className="mt-3 text-sm opacity-75">
            Verifique o subdomínio informado ou volte ao Hub da Face Match para escolher um espaço ativo.
          </p>
        </section>
      </ClientShell>
    );
  }

  return (
    <ClientShell tenant={tenant} theme={theme}>
      <ClientHero
        tenant={tenant}
        theme={theme}
        hasEvents={events.length > 0}
        onQuickUpload={() => fileInputRef.current?.click()}
        onQuickCamera={() => cameraInputRef.current?.click()}
        onJumpToStudio={scrollToStudio}
      />

      <section id="studio" ref={studioRef} className="mx-auto max-w-6xl px-3.5 sm:px-6">
        {events.length === 0 && !loading ? (
          <EventSelector
            events={events}
            selectedEventId={null}
            onSelectEvent={handleSelectEvent}
            isLoading={false}
            theme={theme}
            clientLogoUrl={tenant?.branding.logo_url}
            clientName={tenant?.name}
          />
        ) : (
          <motion.div
            variants={prefersReducedMotion ? undefined : fadeInUp}
            initial={prefersReducedMotion ? false : "hidden"}
            animate="visible"
            className={`${theme.cardRadiusClass} border shadow-[0_24px_70px_-30px_rgba(15,17,21,0.14)] overflow-hidden`}
            style={{ borderColor: theme.border, backgroundColor: theme.surfaceBg }}
          >
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-7 sm:py-4"
              style={{ borderColor: theme.border, backgroundColor: `${theme.canvasBg}BF` }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span
                  className={`text-xs font-medium uppercase tracking-wider shrink-0 ${
                    theme.isMonoMeta ? "font-mono" : ""
                  }`}
                  style={{ color: theme.inkMuted }}
                >
                  Eventos
                </span>
                <div className="min-w-0 flex-1">
                  <EventSelector
                    events={events}
                    selectedEventId={selectedEvent?.id || null}
                    onSelectEvent={handleSelectEvent}
                    isLoading={loading}
                    theme={theme}
                  />
                </div>
              </div>
            </div>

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
                    {selectedEvent && (
                      <span
                        className={`text-xs ${theme.isMonoMeta ? "font-mono" : ""}`}
                        style={{ color: theme.inkMuted }}
                      >
                        {selectedEvent.photo_count.toLocaleString("pt-BR")} fotos
                      </span>
                    )}
                  </div>

                  {linkedEventUnavailable && !selectedEvent && !loading && (
                    <div
                      role="status"
                      className={`border px-4 py-3 ${theme.cardRadiusClass}`}
                      style={{ borderColor: theme.border, backgroundColor: theme.surfaceMutedBg }}
                    >
                      <p className="text-sm font-medium" style={{ color: theme.ink }}>
                        Este evento não está disponível.
                      </p>
                      <p className="mt-1 text-xs" style={{ color: theme.inkMuted }}>
                        Ele pode ter sido encerrado ou removido. Escolha outro evento na lista acima.
                      </p>
                    </div>
                  )}

                  <SelfieUploader
                    selectedFile={selectedFile}
                    onFileSelected={handleFilePicked}
                    isSearching={isSearching}
                    fileInputRef={fileInputRef}
                    cameraInputRef={cameraInputRef}
                    theme={theme}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleSearch()}
                  disabled={!selectedEvent || !selectedFile || isSearching}
                  className={`w-full h-12 px-6 inline-flex items-center justify-between text-sm font-medium transition-opacity disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${theme.buttonRadiusClass}`}
                  style={{
                    backgroundColor: selectedEvent && selectedFile ? theme.primary : theme.ink,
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
                        <span>Buscar fotos</span>
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>

              <div
                ref={resultsRef}
                className="lg:col-span-7 p-4 sm:p-7"
                style={{ backgroundColor: theme.surfaceBg }}
              >
                <SearchResultsPanel
                  isSearching={isSearching}
                  searchResponse={searchResponse}
                  onOpenImage={(match) => setActiveModalImage(match)}
                  imageUrlBuilder={imageUrlBuilder}
                  theme={theme}
                />
              </div>
            </div>
          </motion.div>
        )}
      </section>

      <ImageDetailModal
        match={activeModalImage}
        onClose={() => setActiveModalImage(null)}
        imageUrlBuilder={imageUrlBuilder}
        theme={theme}
      />
    </ClientShell>
  );
}
