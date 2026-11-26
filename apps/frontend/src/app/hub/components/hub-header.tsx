import { FaceMatchMark } from "@/themes/brand-marks";

export function HubHeader() {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#211E1D]/8 bg-[#FCF9F2]/90 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <a
          href="/"
          className="inline-flex items-center gap-2.5 text-[#211E1D] hover:opacity-80 transition-opacity"
        >
          <FaceMatchMark size={30} />
          <span className="text-base font-medium tracking-[-0.025em]">Face Match</span>
        </a>
      </div>
    </header>
  );
}
