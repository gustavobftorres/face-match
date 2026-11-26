import { ClientThemeKey } from "@/lib/tenant-api";
import { DaisyMark, WaveHorizon } from "@/components/theme/theme-motifs";

export function FaceMatchMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#0F1115" />
      <path d="M9 12.5V9.5H12" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 12.5V9.5H20" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 19.5V22.5H12" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 19.5V22.5H20" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="3.5" fill="#0D9488" />
    </svg>
  );
}

export function AnyClubMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="anyclub-sunrise" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF3B8B" />
          <stop offset="52%" stopColor="#FF6F4A" />
          <stop offset="100%" stopColor="#FFD23F" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="28" fill="url(#anyclub-sunrise)" />
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cx="32"
          cy="19"
          rx="7.5"
          ry="11"
          fill="#FFFFFF"
          fillOpacity="0.92"
          transform={`rotate(${angle} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="7" fill="#FFD23F" />
    </svg>
  );
}

export function ApogeeMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="30" fill="#F5F2EB" stroke="#0B1020" strokeWidth="2.5" />
      {[0, 45, 90, 135].map((angle) => (
        <rect
          key={angle}
          x="30"
          y="10"
          width="4"
          height="44"
          rx="1"
          fill="#0B1020"
          transform={`rotate(${angle} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="5" fill="#0057FF" />
    </svg>
  );
}

export function ClientBrandMark({
  themeKey,
  size = 28,
  className = "",
}: {
  themeKey: ClientThemeKey;
  size?: number;
  className?: string;
}) {
  if (themeKey === "siqui") {
    return <DaisyMark size={size} className={className} />;
  }
  if (themeKey === "anyclub") {
    return <AnyClubMark size={size} className={className} />;
  }
  if (themeKey === "apogee") {
    return <ApogeeMark size={size} className={className} />;
  }
  return <FaceMatchMark size={size} className={className} />;
}

export function AnyClubHorizon({ className = "" }: { className?: string }) {
  return (
    <div className={`relative w-full overflow-hidden select-none pointer-events-none ${className}`}>
      <svg
        viewBox="0 0 1440 110"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-12 sm:h-16 md:h-20 block"
        preserveAspectRatio="none"
      >
        <path d="M0 58C260 22 520 94 840 48C1120 10 1300 66 1440 38V110H0V58Z" fill="#FFD23F" />
        <path d="M0 74C280 42 560 98 900 64C1160 38 1320 78 1440 56V110H0V74Z" fill="#FF6F4A" />
        <path d="M0 90C320 68 640 104 980 80C1200 64 1340 92 1440 76V110H0V90Z" fill="#C61F61" />
      </svg>
    </div>
  );
}

export function ApogeeFooterRule({ className = "" }: { className?: string }) {
  return (
    <div className={`w-full border-t border-[#0B1020]/12 bg-[#FFFFFF]/70 ${className}`}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-mono text-[#4B5568]">
        <span className="flex items-center gap-2 text-[#0B1020] font-medium">
          <ApogeeMark size={18} />
          APOGEE · BUILDING THE FUTURE
        </span>
        <span>FLORIANÓPOLIS · SC</span>
      </div>
    </div>
  );
}

export function ClientFooterBand({ themeKey, footerLine }: { themeKey: ClientThemeKey; footerLine: string }) {
  if (themeKey === "siqui") {
    return <WaveHorizon />;
  }
  if (themeKey === "anyclub") {
    return <AnyClubHorizon />;
  }
  if (themeKey === "apogee") {
    return <ApogeeFooterRule />;
  }
  return (
    <div className="w-full border-t border-[#0F1115]/10 py-6 text-center text-xs text-[#5A6070]">
      {footerLine}
    </div>
  );
}
