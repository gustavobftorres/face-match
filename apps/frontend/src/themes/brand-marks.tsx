import { useState } from "react";
import { ClientThemeKey } from "@/lib/tenant-api";
import { getClientStaticLogoPath } from "@/lib/host";
import { ClientThemeConfig } from "@/themes/types";
import { DaisyMark, WaveHorizon } from "@/components/theme/theme-motifs";

export function FaceMatchMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      decoding="async"
      className={`object-contain select-none ${className}`}
      style={{ width: size, height: size }}
    />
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
    return <FaceMatchMark size={size} className={className} />;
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
  return <FaceMatchMark size={size} className={className} />;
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

export function ApogeeFooterRule({ className = "", theme }: { className?: string; theme: ClientThemeConfig }) {
  return (
    <div className={`w-full border-t ${className}`} style={{ borderColor: theme.border }}>
      <div
        className="mx-auto max-w-6xl px-4 sm:px-6 py-6 flex items-center justify-between text-xs font-mono"
        style={{ color: theme.inkMuted }}
      >
        <span className="flex items-center gap-2 font-medium" style={{ color: theme.ink }}>
          <ClientLogo slug="apogee" size={20} />
          APOGEE
        </span>
        <span>FLORIANÓPOLIS</span>
      </div>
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
  if (theme.key === "apogee") {
    return <ApogeeFooterRule theme={theme} />;
  }
  return (
    <div
      className="w-full border-t py-6 text-center text-xs"
      style={{ borderColor: theme.border, color: theme.inkMuted }}
    >
      {theme.footerLine}
    </div>
  );
}
