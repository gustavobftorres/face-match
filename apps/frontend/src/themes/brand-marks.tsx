import { useState } from "react";
import { ClientThemeKey } from "@/lib/tenant-api";
import { getClientStaticLogoPath } from "@/lib/host";
import { ClientThemeConfig } from "@/themes/types";
import { DaisyMark, WaveHorizon } from "@/components/theme/theme-motifs";

export const EUAKI_MONOGRAM_PATH =
  "M445.6 259.6C446.3 136.0 361.1 38.7 256 38.7C150.9 38.7 65.7 136.0 65.7 256C65.7 376.0 150.9 473.3 256 473.3C335.5 473.3 398.0 443.4 437.0 396.6L389.5 329.8C339.8 381.0 239.0 392.3 194.9 334.8Z M256.0 84.9Q236.8 168.7 153.1 187.8Q236.8 207.0 256.0 290.8Q275.2 207.0 358.9 187.8Q275.2 168.7 256.0 84.9Z";

export const EUAKI_FLASH_PATH =
  "M256.0 129.6Q267.1 176.8 314.2 187.8Q267.1 198.9 256.0 246.1Q244.9 198.9 197.8 187.8Q244.9 176.8 256.0 129.6Z";

export function EuakiMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <path fillRule="evenodd" clipRule="evenodd" d={EUAKI_MONOGRAM_PATH} fill="#0F1115" />
      <path d={EUAKI_FLASH_PATH} fill="#F5C518" />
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
