import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import { FaceMatchMark } from "@/themes/brand-marks";

export function HubHeader() {
  const { pathname } = useLocation();
  const isSignup = pathname === "/cadastro";

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#211E1D]/8 bg-[#FCF9F2]/90 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-[#211E1D] hover:opacity-80 transition-opacity"
        >
          <FaceMatchMark size={30} />
          <span className="text-base font-medium tracking-[-0.025em]">Face Match</span>
        </Link>

        {isSignup ? (
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-[#211E1D]/15 bg-white text-xs font-medium text-[#211E1D] hover:border-[#211E1D]/30 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Voltar ao Hub</span>
          </Link>
        ) : (
          <Link
            to="/cadastro"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#211E1D] text-xs font-medium text-[#FCF9F2] hover:bg-[#383331] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Criar meu espaço</span>
          </Link>
        )}
      </div>
    </header>
  );
}
