import type { MouseEvent } from "react";

export type TransitionListener = (canvasBg: string | null) => void;
const listeners = new Set<TransitionListener>();
const prefetchedOrigins = new Set<string>();

function notifyListeners(canvasBg: string | null) {
  listeners.forEach((listener) => listener(canvasBg));
}

export function prefetchOrigin(targetUrl: string) {
  if (typeof document === "undefined") return;
  try {
    const parsed = new URL(targetUrl, window.location.href);
    if (prefetchedOrigins.has(parsed.origin)) return;
    prefetchedOrigins.add(parsed.origin);
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = parsed.origin;
    document.head.appendChild(link);
  } catch {
    return;
  }
}

export function navigateWithTransition(
  event: MouseEvent<HTMLAnchorElement>,
  targetUrl: string,
  targetCanvasBg = "#FCF9F2"
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  document.documentElement.style.backgroundColor = targetCanvasBg;
  notifyListeners(targetCanvasBg);
  window.setTimeout(() => {
    window.location.assign(targetUrl);
  }, 150);
}

export function subscribeToTransitions(listener: TransitionListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
