import { FaceMatchMark } from "@/themes/brand-marks";

export function HubHeader({
  clientCount,
  eventCount,
}: {
  clientCount: number;
  eventCount: number;
}) {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#0F1115]/8 bg-[#F8F9FA]/90 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <a href="/" className="inline-flex items-center gap-2.5 text-[#0F1115] hover:opacity-85 transition-opacity">
          <FaceMatchMark size={28} />
          <span className="text-base font-semibold tracking-[-0.025em]">Face Match</span>
        </a>

        <nav className="flex items-center gap-6 text-sm">
          <a href="#clientes" className="text-[#5A6070] hover:text-[#0F1115] transition-colors font-medium">
            Clientes <span className="ml-1 font-mono text-xs text-[#0D9488]">{clientCount}</span>
          </a>
          <a href="#eventos" className="text-[#5A6070] hover:text-[#0F1115] transition-colors font-medium">
            Eventos <span className="ml-1 font-mono text-xs text-[#0D9488]">{eventCount}</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
