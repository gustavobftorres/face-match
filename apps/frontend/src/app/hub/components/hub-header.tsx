import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Search, X } from "lucide-react";
import { EuakiMark } from "@/themes/brand-marks";

export type HubHeaderVariant = "landing" | "directory" | "signup";

interface HubHeaderProps {
  variant?: HubHeaderVariant;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onPreloadHub?: () => void;
  onPreloadLanding?: () => void;
  showProgress?: boolean;
}

export function HubHeader({
  variant,
  searchQuery = "",
  onSearchChange,
  onPreloadHub,
  onPreloadLanding,
  showProgress = false,
}: HubHeaderProps) {
  const { pathname } = useLocation();
  const resolvedVariant: HubHeaderVariant =
    variant ?? (pathname === "/cadastro" ? "signup" : pathname === "/" ? "landing" : "directory");

  const headerRef = useRef<HTMLElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const [showCompactSearch, setShowCompactSearch] = useState(false);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    let frame = 0;
    let maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    let lastScrolled = false;
    let lastCompactSearch = false;

    const recalcBounds = () => {
      maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    };

    const syncScroll = () => {
      frame = 0;
      const y = window.scrollY;
      const nextScrolled = y > 12;
      if (nextScrolled !== lastScrolled) {
        lastScrolled = nextScrolled;
        header.setAttribute("data-scrolled", nextScrolled ? "true" : "false");
      }

      if (showProgress && progressRef.current) {
        const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0;
        progressRef.current.style.transform = `scaleX(${ratio})`;
      }

      if (resolvedVariant === "directory" && onSearchChange) {
        const nextCompact = y > 220;
        if (nextCompact !== lastCompactSearch) {
          lastCompactSearch = nextCompact;
          setShowCompactSearch(nextCompact);
        }
      }
    };

    const onScroll = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(syncScroll);
      }
    };

    const onResize = () => {
      recalcBounds();
      onScroll();
    };

    let resizeObserver: ResizeObserver | null = null;
    if (showProgress && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        recalcBounds();
        onScroll();
      });
      resizeObserver.observe(document.body);
    }

    recalcBounds();
    syncScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      resizeObserver?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [onSearchChange, resolvedVariant, showProgress]);

  const isLanding = resolvedVariant === "landing";
  const isDirectory = resolvedVariant === "directory";

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const linkBase =
    "relative py-1.5 text-[13.5px] sm:text-sm transition-colors whitespace-nowrap";
  const activeLink =
    "font-semibold text-[#0F1115] after:content-[''] after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[2px] after:rounded-full after:bg-[#0F1115]";
  const inactiveLink = "font-medium text-[#58606B] hover:text-[#0F1115]";

  return (
    <header
      ref={headerRef}
      data-scrolled="false"
      className={`sticky top-0 z-40 h-16 border-b transition-[background-color,border-color] duration-200 ${
        isLanding
          ? "border-transparent bg-[#F7F8FA] data-[scrolled=true]:border-zinc-200/90 data-[scrolled=true]:bg-white"
          : "border-zinc-200/80 bg-white data-[scrolled=true]:border-zinc-200"
      }`}
    >
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          viewTransition={!isLanding}
          onClick={isLanding ? scrollToTop : undefined}
          onMouseEnter={!isLanding ? onPreloadLanding : undefined}
          onFocus={!isLanding ? onPreloadLanding : undefined}
          className="inline-flex items-center gap-2.5 text-[#0F1115] hover:opacity-80 transition-opacity shrink-0"
        >
          <EuakiMark size={26} />
          <span className="text-[18px] font-semibold tracking-[-0.035em] leading-none">
            euaki
          </span>
        </Link>

        {isDirectory && onSearchChange && showCompactSearch && (
          <div className="hidden md:block relative flex-1 max-w-xs lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C6470]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar evento ou marca..."
              aria-label="Buscar evento ou marca"
              className="w-full h-9 pl-8.5 pr-8 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-xs text-[#0F1115] placeholder:text-[#5C6470] focus:bg-white focus:outline-none focus:border-[#0F1115]/40 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6470] hover:text-[#0F1115] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <nav aria-label="Navegação principal" className="flex items-center gap-5 sm:gap-7 shrink-0">
          <Link
            to="/"
            viewTransition={!isLanding}
            aria-current={isLanding ? "page" : undefined}
            onClick={isLanding ? scrollToTop : undefined}
            onMouseEnter={!isLanding ? onPreloadLanding : undefined}
            onFocus={!isLanding ? onPreloadLanding : undefined}
            className={`${linkBase} ${isLanding ? activeLink : inactiveLink}`}
          >
            Página inicial
          </Link>
          <Link
            to="/app"
            viewTransition={!isDirectory}
            aria-current={isDirectory ? "page" : undefined}
            onClick={isDirectory ? scrollToTop : undefined}
            onMouseEnter={!isDirectory ? onPreloadHub : undefined}
            onFocus={!isDirectory ? onPreloadHub : undefined}
            className={`${linkBase} ${isDirectory ? activeLink : inactiveLink}`}
          >
            Hub
          </Link>
        </nav>
      </div>

      {showProgress && (
        <div
          ref={progressRef}
          className="pointer-events-none absolute inset-x-0 -bottom-px h-0.5 origin-left bg-[#F5C518] will-change-transform"
          style={{ transform: "scaleX(0)" }}
          aria-hidden="true"
        />
      )}
    </header>
  );
}
