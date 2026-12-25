import { useState } from "react";
import { ClientThemeKey } from "@/lib/tenant-api";
import { getClientStaticLogoPath } from "@/lib/host";
import { ClientThemeConfig } from "@/themes/types";
import { DaisyMark, WaveHorizon } from "@/components/theme/theme-motifs";

export const EUAKI_BLADE_PATH =
  "M447 145 C363 48 193 58 116 147 C32 247 93 370 256 370 C355 370 405 256 339 180 C457 236 421 412 256 412 C105 412 2 309 47 181 C111 -8 355 -11 447 145Z";

export function EuakiMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="#25211f"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <path d={EUAKI_BLADE_PATH} />
      <path d={EUAKI_BLADE_PATH} transform="rotate(180 256 256)" />
      <circle cx="301" cy="211" r="24" fill="#ff4d1c" />
    </svg>
  );
}

export function ClientLogo({
  slug,
  logoUrl,
  name,
  size = 36,
  preferStatic = false,
  className = "",
}: {
  slug?: string | null;
  logoUrl?: string | null;
  name?: string;
  size?: number;
  preferStatic?: boolean;
  className?: string;
}) {
  const staticPath = getClientStaticLogoPath(slug);
  const initialSrc = preferStatic && staticPath ? staticPath : logoUrl || staticPath;
  const [src, setSrc] = useState<string | null>(initialSrc);
  const effectiveSrc = src || staticPath;

  const isFrameless = slug?.toLowerCase() === "siqui";
  const shapeClass = isFrameless
    ? "object-contain"
    : "object-cover rounded-full ring-1 ring-black/8 bg-white";

  if (!effectiveSrc) {
    return <EuakiMark size={size} className={className} />;
  }

  return (
    <img
      src={effectiveSrc}
      alt={name || slug || ""}
      width={size}
      height={size}
      decoding="async"
      onError={() => {
        if (staticPath && effectiveSrc !== staticPath) {
          setSrc(staticPath);
        } else {
          setSrc(null);
        }
      }}
      className={`select-none shrink-0 ${shapeClass} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function ClientBrandMark({
  themeKey,
  logoUrl,
  size = 28,
  className = "",
}: {
  themeKey: ClientThemeKey;
  logoUrl?: string | null;
  size?: number;
  className?: string;
}) {
  if (themeKey === "siqui" && !logoUrl) {
    return <DaisyMark size={size} className={className} />;
  }
  if (themeKey === "anyclub" || themeKey === "apogee" || logoUrl) {
    return <ClientLogo slug={themeKey} logoUrl={logoUrl} size={size} className={className} />;
  }
  return <EuakiMark size={size} className={className} />;
}

const ANYCLUB_HORIZON_COLORS = ["#FFD23F", "#FF6F4A", "#C61F61"];

export function AnyClubHorizon({ className = "", colors = ANYCLUB_HORIZON_COLORS }: { className?: string; colors?: string[] }) {
  return (
    <div className={`relative w-full overflow-hidden select-none pointer-events-none ${className}`}>
      <svg
        viewBox="0 0 1440 110"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-12 sm:h-16 md:h-20 block"
        preserveAspectRatio="none"
      >
        <path d="M0 58C260 22 520 94 840 48C1120 10 1300 66 1440 38V110H0V58Z" fill={colors[0]} />
        <path d="M0 74C280 42 560 98 900 64C1160 38 1320 78 1440 56V110H0V74Z" fill={colors[1]} />
        <path d="M0 90C320 68 640 104 980 80C1200 64 1340 92 1440 76V110H0V90Z" fill={colors[2]} />
      </svg>
    </div>
  );
}

export function ClientFooterBand({ theme }: { theme: ClientThemeConfig }) {
  const motif = theme.motifPalette;
  if (theme.key === "siqui") {
    return <WaveHorizon colors={motif.slice(0, 5)} />;
  }
  if (theme.key === "anyclub") {
    return <AnyClubHorizon colors={[motif[0], motif[1], motif[3]]} />;
  }
  return null;
}
