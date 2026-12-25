import { Link, useNavigate } from "react-router-dom";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Focus,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import type { HubClient } from "@/lib/tenant-api";
import { EUAKI_BLADE_PATH, ClientLogo, EuakiMark } from "@/themes/brand-marks";
import { resolveClientTheme } from "@/themes/registry";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";
import { loadHubClients, readCachedHubClients } from "./hub-clients-cache";
import { LandingHubSection } from "./components/landing-hub-section";
import "./landing.css";

interface PhotoFrame {
  file: string;
  alt: string;
  x: number;
  y: number;
  width: number;
  matchesSelfie: boolean;
}

const PHOTOS: readonly PhotoFrame[] = [
  {
    file: "festival",
    alt: "Participante sorrindo em um festival ao pôr do sol",
    x: 53,
    y: 44,
    width: 28,
    matchesSelfie: true,
  },
  {
    file: "corrida",
    alt: "Corredores à beira-mar",
    x: 49,
    y: 18,
    width: 23,
    matchesSelfie: false,
  },
  {
    file: "pista",
    alt: "Amigas na pista de dança",
    x: 51,
    y: 51,
    width: 36,
    matchesSelfie: true,
  },
];

const AUTO_ADVANCE_MS = 4600;

const STEPS = [
  {
    title: "Encontre seu evento",
    text: "Abra a Euaki e procure a festa, o show ou a corrida de que você participou. Toque no evento para abrir o álbum.",
  },
  {
    title: "Tire uma selfie",
    text: "Autorize a busca por reconhecimento facial e tire uma selfie ou escolha uma foto do seu rosto na galeria.",
  },
  {
    title: "Veja suas fotos",
    text: "Em segundos, a Euaki reúne as fotos em que você aparece. Escolha as favoritas e baixe direto no celular.",
  },
] as const;

interface PreviewTheme {
  id: string;
  label: string;
  swatch: string;
  surface: string;
  ink: string;
  border: string;
  buttonBg: string;
  buttonInk: string;
}

const PREVIEW_THEMES: readonly PreviewTheme[] = [
  {
    id: "amarelo",
    label: "Paleta amarela",
    swatch: "#f5c518",
    surface: "#ffffff",
    ink: "#0f1115",
    border: "#dfe2e7",
    buttonBg: "#f5c518",
    buttonInk: "#0f1115",
  },
  {
    id: "cobalto",
    label: "Paleta cobalto",
    swatch: "#0047d1",
    surface: "#f5f2eb",
    ink: "#0b1020",
    border: "#dfd9cd",
    buttonBg: "#0047d1",
    buttonInk: "#ffffff",
  },
  {
    id: "grafite",
    label: "Paleta grafite",
    swatch: "#0f1115",
    surface: "#ffffff",
    ink: "#0f1115",
    border: "#dde0e5",
    buttonBg: "#0f1115",
    buttonInk: "#ffffff",
  },
  {
    id: "hibisco",
    label: "Paleta hibisco",
    swatch: "#c61f61",
    surface: "#faf6f0",
    ink: "#1c1917",
    border: "#e5dbd0",
    buttonBg: "#c61f61",
    buttonInk: "#ffffff",
  },
];

const ORGANIZER_ROI = [
  {
    title: "Molduras personalizadas para o seu evento",
    text: "Personalize a página com seu logo, suas cores e molduras exclusivas para o público baixar e postar nos stories com a cara da sua marca.",
  },
  {
    title: "Mais fotos compartilhadas e alcance orgânico",
    text: "Quando cada pessoa encontra suas fotos em segundos, muito mais gente compartilha e marca o evento — ampliando o engajamento orgânico sem mídia paga.",
  },
  {
    title: "Mais ingressos vendidos no próximo evento",
    text: "Quem volta para buscar e postar as próprias fotos mantém a sua marca viva no pós-evento e chega mais quente para o próximo lote.",
  },
] as const;

interface GroupFace {
  x: number;
  y: number;
  width: number;
}

const GROUP_FACES: readonly GroupFace[] = [
  { x: 58, y: 61, width: 22 },
  { x: 27, y: 29, width: 22 },
  { x: 49, y: 29, width: 21 },
  { x: 70, y: 33, width: 22 },
  { x: 34, y: 60, width: 21 },
  { x: 79, y: 69, width: 22 },
];

const EMAIL = "contact@euaki.app";
const MESSAGE =
  "Oi, Euaki! Quero uma proposta para o meu evento.\n\nTipo de evento: \nData: \nPúblico estimado: \n";
const MAILTO = `mailto:${EMAIL}?subject=${encodeURIComponent("Proposta para meu evento")}&body=${encodeURIComponent(MESSAGE)}`;

let hubChunkPreloaded = false;

function preloadHubPage() {
  if (hubChunkPreloaded) return;
  hubChunkPreloaded = true;
  void import("./page");
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useRevealOnce<T extends HTMLElement>(threshold = 0.16) {
  const [node, setNode] = useState<T | null>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  const ref = useCallback((element: T | null) => {
    setNode(element);
  }, []);

  useEffect(() => {
    if (visible || !node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, threshold, visible]);

  return { ref, visible };
}

function Brand() {
  return (
    <Link className="eu-brand" to="/" onClick={() => window.scrollTo({ top: 0 })}>
      <EuakiMark size={26} />
      <span>Euaki</span>
    </Link>
  );
}

function FocusReticle({
  x,
  y,
  width,
  pulse,
  withTally = false,
}: {
  x: number;
  y: number;
  width: number;
  pulse?: number;
  withTally?: boolean;
}) {
  return (
    <div
      key={pulse}
      className={pulse ? "eu-focus eu-focus-pulse" : "eu-focus"}
      style={{ left: `${x}%`, top: `${y}%`, width: `${width}%` }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100">
        <path
          d="M3 25V9Q3 3 9 3H25 M75 3H91Q97 3 97 9V25 M97 75V91Q97 97 91 97H75 M25 97H9Q3 97 3 91V75"
          fill="none"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {withTally && <span className="eu-focus-tally" />}
    </div>
  );
}

function ShutterOverlay() {
  return (
    <div className="eu-shutter" aria-hidden="true">
      <div className="eu-shutter-veil" />
      <svg className="eu-aperture" viewBox="0 0 512 512" fill="#f7f8fa">
        <path d={EUAKI_BLADE_PATH} />
        <path d={EUAKI_BLADE_PATH} transform="rotate(180 256 256)" />
        <circle className="eu-spark" cx="301" cy="211" r="24" fill="#f5c518" />
      </svg>
      <div className="eu-shutter-flash" />
    </div>
  );
}

function PhotoStage() {
  const reduced = prefersReducedMotion();
  const [slide, setSlide] = useState({ current: 0, previous: null as number | null, dir: 1, seq: 0 });
  const [stage, setStage] = useState<"idle" | "intro" | "ready">(reduced ? "ready" : "idle");
  const [take, setTake] = useState(0);
  const [pulse, setPulse] = useState(0);
  const [paused, setPaused] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ active: false, pointerId: -1, startX: 0, deltaX: 0 });

  useEffect(() => {
    if (stage !== "idle") return;
    const node = stageRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setStage("intro");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setStage("intro");
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [stage]);

  useEffect(() => {
    if (stage !== "intro") return;
    const timer = window.setTimeout(() => setStage("ready"), 860);
    return () => window.clearTimeout(timer);
  }, [stage, take]);

  const goTo = useCallback((nextIndex: number, explicitDir?: number) => {
    const normalized = ((nextIndex % PHOTOS.length) + PHOTOS.length) % PHOTOS.length;
    setStage("ready");
    setSlide((prev) => {
      if (prev.current === normalized) return prev;
      const dir = explicitDir ?? (normalized > prev.current ? 1 : -1);
      return { current: normalized, previous: prev.current, dir, seq: prev.seq + 1 };
    });
  }, []);

  const move = useCallback((delta: number) => {
    setStage("ready");
    setSlide((prev) => {
      const next = (prev.current + delta + PHOTOS.length) % PHOTOS.length;
      return { current: next, previous: prev.current, dir: delta >= 0 ? 1 : -1, seq: prev.seq + 1 };
    });
  }, []);

  useEffect(() => {
    if (stage !== "ready" || paused || reduced) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        move(1);
      }
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [stage, paused, reduced, slide.seq, move]);

  const replay = () => {
    if (prefersReducedMotion()) return;
    setTake((value) => value + 1);
    setStage("intro");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    }
  };

  const resetDragVisual = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.removeAttribute("data-dragging");
    viewport.style.setProperty("--drag-x", "0px");
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    setPaused(true);
    dragRef.current = { active: true, pointerId: event.pointerId, startX: event.clientX, deltaX: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.setAttribute("data-dragging", "true");
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - dragRef.current.startX;
    dragRef.current.deltaX = deltaX;
    const clamped = Math.max(-110, Math.min(110, deltaX));
    event.currentTarget.style.setProperty("--drag-x", `${clamped}px`);
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return;
    const { deltaX } = dragRef.current;
    dragRef.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resetDragVisual();
    setPaused(false);
    if (cancelled) return;
    if (Math.abs(deltaX) >= 44) {
      move(deltaX < 0 ? 1 : -1);
    } else if (Math.abs(deltaX) < 8) {
      move(1);
    }
  };

  const activePhoto = PHOTOS[slide.current];

  return (
    <div
      ref={stageRef}
      className="eu-gallery"
      data-stage={stage}
      data-dir={slide.dir > 0 ? "next" : "prev"}
      data-paused={paused}
      role="group"
      aria-label="Exemplos de fotos de eventos"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <div className="eu-frame">
        <div
          ref={viewportRef}
          className="eu-viewport"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
        >
          {PHOTOS.map(({ file, alt, x, y, width }, index) => {
            const isActive = index === slide.current;
            const isPrevious = index === slide.previous && slide.seq > 0;
            const slideClass = isActive
              ? slide.seq > 0
                ? "eu-slide is-active is-entering"
                : "eu-slide is-active"
              : isPrevious
                ? "eu-slide is-leaving"
                : "eu-slide";
            return (
              <div key={file} className={slideClass} aria-hidden={!isActive}>
                <img
                  src={`/${file}.webp`}
                  alt={alt}
                  width={620}
                  height={620}
                  decoding="async"
                  fetchPriority={index === 0 ? "high" : "auto"}
                  draggable={false}
                />
                {isActive && (
                  <>
                    {stage === "ready" && slide.seq > 0 && (
                      <div key={`scan-${slide.seq}`} className="eu-scan-beam" aria-hidden="true" />
                    )}
                    <FocusReticle
                      key={`reticle-${slide.seq}`}
                      x={x}
                      y={y}
                      width={width}
                      pulse={pulse}
                      withTally
                    />
                  </>
                )}
              </div>
            );
          })}

          <button
            type="button"
            className={activePhoto.matchesSelfie ? "eu-match is-visible" : "eu-match"}
            aria-label="Destacar rosto correspondente à selfie"
            aria-hidden={!activePhoto.matchesSelfie}
            tabIndex={activePhoto.matchesSelfie ? 0 : -1}
            onMouseEnter={() => setPulse((value) => value + 1)}
            onClick={(event) => {
              event.stopPropagation();
              setPulse((value) => value + 1);
            }}
          >
            <img
              src="/selfie.webp"
              alt="Selfie da participante"
              width={620}
              height={620}
              decoding="async"
              draggable={false}
            />
            <span aria-hidden="true">
              <Check size={11} strokeWidth={3} />
            </span>
          </button>

          {stage === "intro" && <ShutterOverlay key={take} />}
        </div>

        <div className="eu-bar">
          <div className="eu-strip" role="tablist" aria-label="Selecionar foto de exemplo">
            {PHOTOS.map(({ file, alt }, index) => {
              const isSelected = index === slide.current;
              return (
                <button
                  key={file}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`Ver foto 0${index + 1}: ${alt}`}
                  className={isSelected ? "eu-thumb is-active" : "eu-thumb"}
                  onClick={() => goTo(index)}
                >
                  <img
                    src={`/${file}.webp`}
                    alt=""
                    width={620}
                    height={620}
                    decoding="async"
                    draggable={false}
                  />
                  {isSelected && stage === "ready" && !reduced && (
                    <span
                      key={slide.seq}
                      className="eu-thumb-progress"
                      style={{ "--auto-ms": `${AUTO_ADVANCE_MS}ms` } as CSSProperties}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="eu-controls">
            <span className="eu-counter" aria-live="polite" aria-atomic="true">
              0{slide.current + 1} <span>/ 0{PHOTOS.length}</span>
              <span className="sr-only">{activePhoto.alt}</span>
            </span>
            <button type="button" aria-label="Foto anterior" onClick={() => move(-1)}>
              <ArrowLeft size={15} />
            </button>
            <button type="button" aria-label="Próxima foto" onClick={() => move(1)}>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="eu-replay"
              aria-label="Repetir animação"
              title="Repetir animação"
              onClick={replay}
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function OrganizerPreview({ visible }: { visible: boolean }) {
  const [themeIndex, setThemeIndex] = useState(0);
  const [faceState, setFaceState] = useState<{ index: number | null; scanKey: number }>({
    index: null,
    scanKey: 0,
  });
  const theme = PREVIEW_THEMES[themeIndex];

  const cycleFace = () => {
    setFaceState((current) => ({
      index: current.index === null ? 0 : (current.index + 1) % GROUP_FACES.length,
      scanKey: current.scanKey + 1,
    }));
  };

  const previewStyle = {
    "--preview-surface": theme.surface,
    "--preview-ink": theme.ink,
    "--preview-border": theme.border,
    "--preview-btn-bg": theme.buttonBg,
    "--preview-btn-ink": theme.buttonInk,
  } as CSSProperties;

  const activeFace = faceState.index === null ? null : GROUP_FACES[faceState.index];

  return (
    <div className="eu-example" data-visible={visible} style={previewStyle}>
      <div className="eu-example-media" onClick={cycleFace}>
        <img
          src="/festa.webp"
          alt="Amigos em uma festa universitária"
          width={1000}
          height={1000}
          loading="lazy"
          decoding="async"
        />
        <div className="eu-moldura" aria-hidden="true">
          <span className="eu-moldura-badge">
            <span className="eu-moldura-mark">
              <EuakiMark size={12} />
            </span>
            Festa do curso
          </span>
        </div>
        {faceState.scanKey > 0 && (
          <div key={`scan-${faceState.scanKey}`} className="eu-scan-beam" aria-hidden="true" />
        )}
        {activeFace && (
          <FocusReticle
            key={`face-${faceState.scanKey}`}
            x={activeFace.x}
            y={activeFace.y}
            width={activeFace.width}
            withTally
          />
        )}
      </div>

      <div className="eu-example-footer">
        <div className="eu-example-brand">
          <EuakiMark size={22} />
          <span>Festa do curso</span>
        </div>

        <div className="eu-example-tools">
          <div className="eu-swatches" role="radiogroup" aria-label="Simular cores da marca">
            {PREVIEW_THEMES.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={index === themeIndex}
                aria-label={item.label}
                title={item.label}
                className={index === themeIndex ? "eu-swatch is-active" : "eu-swatch"}
                style={{ backgroundColor: item.swatch }}
                onClick={() => setThemeIndex(index)}
              />
            ))}
          </div>

          <button type="button" className="eu-example-cta" onClick={cycleFace}>
            Buscar com selfie <Focus size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function ContactEmail() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="eu-email-row">
      <a className="eu-email-link" href={MAILTO}>
        {EMAIL}
      </a>
      <button
        type="button"
        className="eu-copy-btn"
        aria-label="Copiar endereço de e-mail"
        title={copied ? "Copiado" : "Copiar e-mail"}
        onClick={() => void copyEmail()}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "E-mail copiado" : ""}
      </span>
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [hubClients, setHubClients] = useState<HubClient[]>(() => readCachedHubClients() ?? []);
  const [isLoadingClients, setIsLoadingClients] = useState(() => readCachedHubClients() === null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  const hubReveal = useRevealOnce<HTMLElement>(0.1);
  const proofReveal = useRevealOnce<HTMLDivElement>(0.25);
  const stepsReveal = useRevealOnce<HTMLElement>(0.18);
  const orgReveal = useRevealOnce<HTMLElement>(0.18);
  const contactReveal = useRevealOnce<HTMLElement>(0.2);

  useEffect(() => {
    let active = true;
    void loadHubClients()
      .then((clients) => {
        if (!active) return;
        setHubClients(clients);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoadingClients(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    const updateScroll = () => {
      frame = 0;
      const y = window.scrollY;
      setScrolled(y > 12);
      const bar = progressRef.current;
      if (bar) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
        bar.style.transform = `scaleX(${ratio})`;
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(updateScroll);
    };
    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const quickClients = useMemo(() => hubClients.slice(0, 3), [hubClients]);

  const instantMatches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return hubClients
      .filter((client) => {
        const matchesEvent = client.recent_events.some((event) =>
          event.name.toLowerCase().includes(query),
        );
        return (
          matchesEvent ||
          client.name.toLowerCase().includes(query) ||
          client.slug.toLowerCase().includes(query)
        );
      })
      .slice(0, 3);
  }, [hubClients, searchQuery]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    preloadHubPage();
    const trimmed = searchQuery.trim();
    const target = trimmed ? `/app?q=${encodeURIComponent(trimmed)}` : "/app";
    void navigate(target, { viewTransition: true });
  };

  return (
    <div className="eu">
      <title>Euaki | Encontre suas fotos com uma selfie</title>

      <header className={scrolled ? "eu-header is-scrolled" : "eu-header"}>
        <div className="eu-wrap eu-header-inner">
          <Brand />
          <nav aria-label="Navegação principal">
            <a href="#eventos">Eventos</a>
            <a href="#como-funciona">Como funciona</a>
            <a href="#recursos">Para organizadores</a>
          </nav>
          <Link
            to="/app"
            viewTransition
            className="eu-button eu-button-sm"
            onMouseEnter={preloadHubPage}
            onFocus={preloadHubPage}
          >
            Ver eventos <ArrowUpRight size={15} />
          </Link>
        </div>
        <div ref={progressRef} className="eu-scroll-progress" aria-hidden="true" />
      </header>

      <main>
        <section className="eu-wrap eu-hero">
          <div className="eu-hero-copy">
            <h1>
              <span className="eu-line-mask">
                <span className="eu-line" style={{ "--line-index": 0 } as CSSProperties}>
                  Se encontre
                </span>
              </span>
              <span className="eu-line-mask">
                <span className="eu-line" style={{ "--line-index": 1 } as CSSProperties}>
                  no meio da
                </span>
              </span>
              <span className="eu-line-mask">
                <span className="eu-line" style={{ "--line-index": 2 } as CSSProperties}>
                  multidão.
                </span>
              </span>
            </h1>

            <p className="eu-hero-sub">
              Foi à festa, ao show ou à corrida? Tire uma selfie e encontre suas fotos sem precisar olhar o
              álbum inteiro.
            </p>

            <form className="eu-hero-search" onSubmit={handleSearchSubmit} role="search">
              <div className="eu-search-field">
                <Search className="eu-search-icon" size={17} aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onFocus={preloadHubPage}
                  placeholder="Buscar evento ou marca..."
                  aria-label="Buscar evento ou organizador"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="eu-search-clear"
                    aria-label="Limpar busca"
                    onClick={() => setSearchQuery("")}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="eu-button eu-button-yellow eu-search-submit"
                onMouseEnter={preloadHubPage}
              >
                Buscar fotos <ArrowRight size={15} />
              </button>
            </form>

            {instantMatches.length > 0 && (
              <div className="eu-instant-matches" aria-label="Resultados rápidos">
                {instantMatches.map((client) => {
                  const theme = resolveClientTheme(client);
                  const latest = client.recent_events[0];
                  const href = latest ? latest.url : client.url;
                  return (
                    <a
                      key={client.id}
                      href={href}
                      className="eu-instant-item"
                      onMouseEnter={() => prefetchOrigin(href)}
                      onClick={(event) => navigateWithTransition(event, href, theme.canvasBg)}
                    >
                      <ClientLogo
                        slug={client.slug}
                        logoUrl={client.branding.logo_url}
                        name={client.name}
                        size={26}
                        preferStatic
                      />
                      <span className="eu-instant-name">{client.name}</span>
                      {latest && <span className="eu-instant-event">{latest.name}</span>}
                      <ArrowUpRight size={14} className="eu-instant-arrow" />
                    </a>
                  );
                })}
              </div>
            )}

            <div className="eu-quick-row">
              {quickClients.map((client) => {
                const theme = resolveClientTheme(client);
                return (
                  <a
                    key={client.id}
                    href={client.url}
                    className="eu-quick-chip"
                    onMouseEnter={() => prefetchOrigin(client.url)}
                    onFocus={() => prefetchOrigin(client.url)}
                    onClick={(event) => navigateWithTransition(event, client.url, theme.canvasBg)}
                  >
                    <ClientLogo
                      slug={client.slug}
                      logoUrl={client.branding.logo_url}
                      name={client.name}
                      size={20}
                      preferStatic
                    />
                    <span>{client.name}</span>
                  </a>
                );
              })}
              <Link
                to="/app"
                viewTransition
                className="eu-quick-all"
                onMouseEnter={preloadHubPage}
                onFocus={preloadHubPage}
              >
                Todos os eventos <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>

          <PhotoStage />
        </section>

        <LandingHubSection
          clients={hubClients}
          isLoading={isLoadingClients}
          searchQuery={searchQuery}
          onClearSearch={() => setSearchQuery("")}
          onPreloadHub={preloadHubPage}
          visible={hubReveal.visible}
          sectionRef={hubReveal.ref}
        />

        <div ref={proofReveal.ref} className="eu-proof" data-visible={proofReveal.visible}>
          <div className="eu-wrap eu-proof-inner">
            <div className="eu-proof-thumbs" aria-hidden="true">
              <img
                className="eu-proof-selfie"
                src="/selfie.webp"
                alt=""
                width={620}
                height={620}
                decoding="async"
              />
              <svg className="eu-proof-arrow" viewBox="0 0 36 14" fill="none">
                <path
                  d="M1 7H34M28 1L34 7L28 13"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="eu-proof-pair">
                <img
                  src="/festival.webp"
                  alt=""
                  width={620}
                  height={620}
                  loading="lazy"
                  decoding="async"
                />
                <img
                  src="/pista.webp"
                  alt=""
                  width={620}
                  height={620}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
            <p className="eu-proof-text">
              <span>Uma selfie.</span> <strong>Olha Euaki!</strong>
            </p>
          </div>
        </div>

        <section
          id="como-funciona"
          ref={stepsReveal.ref}
          className="eu-wrap eu-section"
          data-visible={stepsReveal.visible}
        >
          <h2 className="eu-reveal-heading">
            <span className="eu-muted-line">Milhares de fotos.</span>
            <br />
            As suas em segundos.
          </h2>
          <ol className="eu-steps">
            {STEPS.map(({ title, text }, index) => (
              <li key={title} style={{ "--step-index": index } as CSSProperties}>
                <span className="eu-step-index">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="recursos"
          ref={orgReveal.ref}
          className="eu-wrap eu-section eu-organizers"
          data-visible={orgReveal.visible}
        >
          <OrganizerPreview visible={orgReveal.visible} />
          <div className="eu-organizers-copy">
            <p className="eu-eyebrow">Para organizadores</p>
            <h2>
              O pós-evento
              <br />
              também é seu.
            </h2>
            <div className="eu-feature-list">
              {ORGANIZER_ROI.map(({ title, text }) => (
                <div key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="contato"
          ref={contactReveal.ref}
          className="eu-wrap eu-contact-wrap"
          data-visible={contactReveal.visible}
        >
          <div className="eu-contact">
            <div className="eu-contact-lead">
              <p className="eu-eyebrow eu-eyebrow-dark">Preços e contato</p>
              <h2>
                Qual é o seu
                <br />
                próximo evento?
              </h2>
            </div>
            <div className="eu-contact-body">
              <p>
                Conta pra gente o que você está preparando e quantas pessoas espera receber. A gente monta
                uma proposta pro seu evento.
              </p>
              <div className="eu-contact-actions">
                <a className="eu-button eu-button-yellow" href={MAILTO}>
                  Pedir uma proposta <ArrowUpRight size={17} />
                </a>
                <ContactEmail />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="eu-footer">
        <div className="eu-wrap eu-footer-inner">
          <Brand />
          <Link
            to="/app"
            viewTransition
            className="eu-link-quiet"
            onMouseEnter={preloadHubPage}
            onFocus={preloadHubPage}
          >
            Buscar minhas fotos <ArrowUpRight size={15} />
          </Link>
        </div>
      </footer>
    </div>
  );
}
