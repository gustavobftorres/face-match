import { Link, useLocation } from "react-router-dom";
import { EuakiMark } from "@/themes/brand-marks";

export function HubFooter() {
  const { pathname } = useLocation();
  const currentYear = new Date().getFullYear();

  const scrollToClients = () => {
    const target = document.getElementById("clientes");
    if (target) {
      target.scrollIntoView({ behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <footer className="mt-16 border-t border-zinc-200/80 bg-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link to="/" className="inline-flex items-center gap-2 text-[#0F1115] hover:opacity-80 transition-opacity">
              <EuakiMark size={24} />
              <span className="text-sm font-semibold tracking-[-0.02em]">Euaki</span>
            </Link>
            <p className="text-xs text-[#5C6470]">Encontre suas fotos em segundos.</p>
          </div>

          <nav className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#0F1115]">
            {pathname === "/app" ? (
              <button
                type="button"
                onClick={scrollToClients}
                className="hover:opacity-70 transition-opacity cursor-pointer"
              >
                Clientes
              </button>
            ) : (
              <Link to="/app" className="hover:opacity-70 transition-opacity">
                Clientes
              </Link>
            )}
            <Link to="/#recursos" className="hover:opacity-70 transition-opacity">
              Para organizadores
            </Link>
            <Link to="/cadastro" className="hover:opacity-70 transition-opacity">
              Criar meu espaço
            </Link>
          </nav>
        </div>

        <div className="pt-4 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#5C6470]">
          <span>© {currentYear} Euaki</span>
          <span>Florianópolis, SC</span>
        </div>
      </div>
    </footer>
  );
}