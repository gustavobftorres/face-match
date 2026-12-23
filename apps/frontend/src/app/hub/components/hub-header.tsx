import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Search, X } from "lucide-react";
import { FaceMatchMark } from "@/themes/brand-marks";

interface HubHeaderProps {
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
}

export function HubHeader({ searchQuery = "", onSearchChange }: HubHeaderProps) {
  const { pathname } = useLocation();
  const isSignup = pathname === "/cadastro";
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (isSignup) return;
    const onScroll = () => {
      setScrolled(window.scrollY > 88);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isSignup]);

  const visible = isSignup || scrolled;

  return (
    <header
      aria-hidden={!visible}
      className={`${
        isSignup ? "sticky" : "fixed inset-x-0"
      } top-0 z-40 h-16 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md transition-all duration-200 ${
        visible ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0 pointer-events-none"
      }`}
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          tabIndex={visible ? 0 : -1}
          className="inline-flex items-center gap-2.5 text-[#0F1115] hover:opacity-80 transition-opacity shrink-0"
        >
          <FaceMatchMark size={26} />
          <span className="text-sm font-semibold tracking-[-0.02em]">Face Match</span>
        </Link>

        {isSignup ? (
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl border border-zinc-200 bg-white text-xs font-medium text-[#0F1115] hover:bg-zinc-50 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Voltar</span>
          </Link>
        ) : (
          onSearchChange && (
            <div className="relative w-full max-w-xs sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C6470]" />
              <input
                type="search"
                tabIndex={visible ? 0 : -1}
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar evento ou marca..."
                className="w-full h-9 pl-9 pr-8 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-xs text-[#0F1115] placeholder:text-[#5C6470] focus:bg-white focus:outline-none focus:border-[#0F1115]/40 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  tabIndex={visible ? 0 : -1}
                  onClick={() => onSearchChange("")}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6470] hover:text-[#0F1115] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )
        )}
      </div>
    </header>
  );
}