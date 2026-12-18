import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { FaceMatchMark } from "@/themes/brand-marks";

export function HubFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-[#211E1D]/10 bg-white/70">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="space-y-2 max-w-sm">
            <Link to="/" className="inline-flex items-center gap-2 text-[#211E1D] hover:opacity-80 transition-opacity">
              <FaceMatchMark size={24} />
              <span className="text-sm font-semibold tracking-[-0.02em]">Face Match</span>
            </Link>
            <p className="text-xs leading-relaxed text-[#6E675F]">
              Encontre suas fotos de eventos, corridas, comunidades e festas em segundos usando reconhecimento facial.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
            <nav className="flex items-center gap-4 text-xs font-medium text-[#211E1D]">
              <Link to="/" className="hover:opacity-70 transition-opacity">
                Clientes e álbuns
              </Link>
              <Link to="/cadastro" className="hover:opacity-70 transition-opacity">
                Para produtoras e fotógrafos
              </Link>
            </nav>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#211E1D]/10 bg-[#FCF9F2] px-3 py-1.5 text-[11px] text-[#6E675F]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#E6511A] shrink-0" />
              <span>LGPD · selfies nunca armazenadas</span>
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-[#211E1D]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#6E675F]">
          <span>© {currentYear} Face Match. Todos os direitos reservados.</span>
          <span>Florianópolis · Brasil</span>
        </div>
      </div>
    </footer>
  );
}