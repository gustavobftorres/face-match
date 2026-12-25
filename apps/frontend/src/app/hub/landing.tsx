import { Link } from "react-router-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Focus,
  RotateCcw,
  Search,
} from "lucide-react";
import { EUAKI_BLADE_PATH, EuakiMark } from "@/themes/brand-marks";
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
    id: "areia",
    label: "Paleta quente",
    swatch: "#c75325",
    surface: "#fcf9f2",
    ink: "#211e1d",
    border: "#e5dccb",
    buttonBg: "#211e1d",
    buttonInk: "#fcf9f2",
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

function useRevealOnce<T extends HTMLElement>(threshold = 0.2) {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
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
      { threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, visible]);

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
}: {
  x: number;
  y: number;
  width: number;
  pulse?: number;
}) {
  return (
    <svg
      key={pulse}
      className={pulse ? "eu-focus eu-focus-pulse" : "eu-focus"}
      style={{ left: `${x}%`, top: `${y}%`, width: `${width}%` }}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <path
        d="M3 25V9Q3 3 9 3H25 M75 3H91Q97 3 97 9V25 M97 75V91Q97 97 91 97H75 M25 97H9Q3 97 3 91V75"
        fill="none"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ShutterOverlay() {
  return (
    <div className="eu-shutter" aria-hidden="true">
      <div className="eu-shutter-veil" />
      <svg className="eu-aperture" viewBox="0 0 512 512" fill="#f7f8fa">
        <path d={EUAKI_BLADE_PATH} />
        <path d={EUAKI_BLADE_PATH} transform="rotate(180 256 256)" />
        <circle className="eu-spark" cx="301" cy="211" r="24" fill="#ff4d1c" />
      </svg>
      <div className="eu-shutter-flash" />
    </div>
  );
}

function PhotoStage() {
  const reduced = prefersReducedMotion();
  const [current, setCurrent] = useState(0);
  const [stage, setStage] = useState<"idle" | "intro" | "ready">(reduced ? "ready" : "idle");
  const [take, setTake] = useState(0);
  const [pulse, setPulse] = useState(0);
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
    const timer = window.setTimeout(() => setStage("ready"), 840);
    return () => window.clearTimeout(timer);
  }, [stage, take]);

  const select = useCallback((nextIndex: number) => {
    const normalized = ((nextIndex % PHOTOS.length) + PHOTOS.length) % PHOTOS.length;
    setStage("ready");
    setCurrent(normalized);
  }, []);

  const move = useCallback(
    (delta: number) => {
      setStage("ready");
      setCurrent((value) => (value + delta + PHOTOS.length) % PHOTOS.length);
    },
    [],
  );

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
    dragRef.current = { active: true, pointerId: event.pointerId, startX: event.clientX, deltaX: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.setAttribute("data-dragging", "true");
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - dragRef.current.startX;
    dragRef.current.deltaX = deltaX;
    const clamped = Math.max(-96, Math.min(96, deltaX));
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
    if (cancelled) return;
    if (Math.abs(deltaX) >= 44) {
      move(deltaX < 0 ? 1 : -1);
    } else if (Math.abs(deltaX) < 8) {
      move(1);
    }
  };

  const activePhoto = PHOTOS[current];

  return (
    <div
      ref={stageRef}
      className="eu-gallery"
      data-stage={stage}
      role="group"
      aria-label="Exemplos de fotos de eventos"
      tabIndex={0}
      onKeyDown={handleKeyDown}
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
            const isActive = index === current;
            return (
              <div
                key={file}
                className={isActive ? "eu-slide is-active" : "eu-slide"}
                aria-hidden={!isActive}
              >
                <img
                  src={`/${file}.webp`}
                  alt={alt}
                  width={620}
                  height={620}
                  decoding="async"
                  fetchPriority={index === 0 ? "high" : "auto"}
                  draggable={false}
                />
                {isActive && <FocusReticle x={x} y={y} width={width} pulse={pulse} />}
              </div>
            );
          })}

          {activePhoto.matchesSelfie && (
            <button
              type="button"
              className="eu-match"
              aria-label="Destacar rosto correspondente à selfie"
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
          )}

          {stage === "intro" && <ShutterOverlay key={take} />}
        </div>

        <div className="eu-bar">
          <div className="eu-strip" role="tablist" aria-label="Selecionar foto de exemplo">
            {PHOTOS.map(({ file, alt }, index) => {
              const isSelected = index === current;
              return (
                <button
                  key={file}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`Ver foto 0${index + 1}: ${alt}`}
                  className={isSelected ? "eu-thumb is-active" : "eu-thumb"}
                  onClick={() => select(index)}
                >
                  <img
                    src={`/${file}.webp`}
                    alt=""
                    width={620}
                    height={620}
                    decoding="async"
                    draggable={false}
                  />
                </button>
              );
            })}
          </div>

          <div className="eu-controls">
            <span className="eu-counter" aria-live="polite" aria-atomic="true">
              0{current + 1} <span>/ 0{PHOTOS.length}</span>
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

function OrganizerPreview() {
  const [themeIndex, setThemeIndex] = useState(0);
  const [faceIndex, setFaceIndex] = useState<number | null>(null);
  const theme = PREVIEW_THEMES[themeIndex];

  const cycleFace = () => {
    setFaceIndex((current) => (current === null ? 0 : (current + 1) % GROUP_FACES.length));
  };

  const previewStyle = {
    "--preview-surface": theme.surface,
    "--preview-ink": theme.ink,
    "--preview-border": theme.border,
    "--preview-btn-bg": theme.buttonBg,
    "--preview-btn-ink": theme.buttonInk,
  } as CSSProperties;

  const activeFace = faceIndex === null ? null : GROUP_FACES[faceIndex];

  return (
    <div className="eu-example" style={previewStyle}>
      <div className="eu-example-media" onClick={cycleFace}>
        <img
          src="/festa.webp"
          alt="Amigos em uma festa universitária"
          width={1000}
          height={1000}
          loading="lazy"
          decoding="async"
        />
        {activeFace && (
          <FocusReticle
            key={faceIndex}
            x={activeFace.x}
            y={activeFace.y}
            width={activeFace.width}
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
  const [scrolled, setScrolled] = useState(false);
  const proofReveal = useRevealOnce<HTMLDivElement>(0.25);
  const stepsReveal = useRevealOnce<HTMLOListElement>(0.2);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="eu">
      <title>Euaki | Encontre suas fotos com uma selfie</title>

      <header className={scrolled ? "eu-header is-scrolled" : "eu-header"}>
        <div className="eu-wrap eu-header-inner">
          <Brand />
          <nav aria-label="Navegação principal">
            <a href="#como-funciona">Como funciona</a>
            <a href="#recursos">Para organizadores</a>
          </nav>
          <Link
            to="/app"
            className="eu-button eu-button-sm"
            onMouseEnter={preloadHubPage}
            onFocus={preloadHubPage}
          >
            Buscar minhas fotos <ArrowUpRight size={15} />
          </Link>
        </div>
      </header>

      <main>
        <section className="eu-wrap eu-hero">
          <div className="eu-hero-copy">
            <h1>
              Se encontre
              <br />
              no meio da
              <br />
              multidão.
            </h1>
            <p>
              Foi à festa, ao show ou à corrida? Tire uma selfie e encontre suas fotos sem precisar olhar o
              álbum inteiro.
            </p>
            <div className="eu-actions">
              <Link
                className="eu-button"
                to="/app"
                onMouseEnter={preloadHubPage}
                onFocus={preloadHubPage}
              >
                Buscar minhas fotos <Search size={16} />
              </Link>
              <a className="eu-link-quiet" href="#como-funciona">
                Como funciona <ArrowDown size={15} />
              </a>
            </div>
          </div>
          <PhotoStage />
        </section>

        <div ref={proofReveal.ref} className="eu-proof" data-visible={proofReveal.visible}>
          <div className="eu-wrap eu-proof-inner">
            <div className="eu-proof-thumbs" aria-hidden="true">
              <img
                className="eu-proof-selfie"
                src="/selfie.webp"
                alt=""
                width={620}
                height={620}
                loading="lazy"
                decoding="async"
              />
              <ArrowRight className="eu-proof-arrow" size={18} />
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

        <section id="como-funciona" className="eu-wrap eu-section">
          <h2>
            <span className="eu-muted-line">Milhares de fotos.</span>
            <br />
            As suas em segundos.
          </h2>
          <ol ref={stepsReveal.ref} className="eu-steps" data-visible={stepsReveal.visible}>
            {STEPS.map(({ title, text }, index) => (
              <li key={title} style={{ "--step-index": index } as CSSProperties}>
                <span className="eu-step-index">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="recursos" className="eu-wrap eu-section eu-organizers">
          <OrganizerPreview />
          <div className="eu-organizers-copy">
            <p className="eu-eyebrow">Para organizadores</p>
            <h2>
              O pós-evento
              <br />
              também é seu.
            </h2>
            <div className="eu-feature-list">
              <div>
                <h3>Sua marca acompanha as fotos</h3>
                <p>
                  Personalize a página com seu logo, suas cores e seu Instagram. Quem voltar para buscar fotos
                  de outro evento encontra os álbuns no mesmo lugar.
                </p>
              </div>
              <div>
                <h3>Menos pedidos no direct</h3>
                <p>
                  O participante pode usar até três selfies de ângulos diferentes para encontrar mais fotos e
                  baixar as favoritas pelo celular.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="contato" className="eu-wrap eu-contact-wrap">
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
                <a className="eu-button eu-button-light" href={MAILTO}>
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
