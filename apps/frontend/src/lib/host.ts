const DEFAULT_HUB_HOSTS = ["localhost", "127.0.0.1"];

function parseHubHosts(): Set<string> {
  const raw = (import.meta.env?.VITE_HUB_HOSTS as string | undefined) || "";
  const configured = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return new Set(configured.length > 0 ? configured : DEFAULT_HUB_HOSTS);
}

export function isHubHostname(hostname?: string): boolean {
  const current = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : "localhost")).toLowerCase();
  return parseHubHosts().has(current);
}

export function inferClientSlugFromHost(hostname?: string): string | null {
  const current = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : "localhost")).toLowerCase();
  if (parseHubHosts().has(current)) {
    return null;
  }
  const labels = current.split(".");
  return labels.length >= 2 ? labels[0] : null;
}

export function resolveHubUrl(locationObj?: Location): string {
  const loc = locationObj ?? (typeof window !== "undefined" ? window.location : undefined);
  if (!loc) return "/";
  const port = loc.port ? `:${loc.port}` : "";
  const host = loc.hostname.toLowerCase();
  const labels = host.split(".");
  if (labels.length >= 2 && labels[labels.length - 1] === "localhost") {
    return `${loc.protocol}//localhost${port}`;
  }
  if (labels.length >= 3) {
    return `${loc.protocol}//${labels.slice(1).join(".")}${port}`;
  }
  const configuredBase = (import.meta.env?.VITE_APP_BASE_DOMAIN as string | undefined)?.trim();
  if (configuredBase) {
    return `${loc.protocol}//${configuredBase}${port}`;
  }
  return `${loc.protocol}//${host}${port}`;
}

export function participantDirectoryUrl(hubOrigin?: string | null): string | null {
  if (import.meta.env.VITE_STANDALONE_CLIENT === "true") return null;
  return new URL("/app", hubOrigin || resolveHubUrl()).href;
}

export function getClientStaticLogoPath(slug?: string | null): string | null {
  if (!slug) return null;
  const normalized = slug.toLowerCase();
  if (normalized === "siqui" || normalized === "anyclub" || normalized === "apogee") {
    return `/clients/${normalized}.png`;
  }
  return null;
}

export const CANVAS_STORAGE_PREFIX = "fm_canvas:";

export function rememberCanvasColor(color: string) {
  if (typeof window === "undefined") return;
  document.documentElement.style.backgroundColor = color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  try {
    window.localStorage.setItem(`${CANVAS_STORAGE_PREFIX}${window.location.hostname.toLowerCase()}`, color);
  } catch {
    return;
  }
}
