import { useEffect, useState } from "react";
import { subscribeToTransitions } from "./domain-transition";

export function DomainTransitionOverlay() {
  const [veilColor, setVeilColor] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToTransitions((next) => setVeilColor(next));
    const onPageShow = () => setVeilColor(null);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      unsubscribe();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  if (!veilColor) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[100] pointer-events-none transition-opacity duration-150 ease-out opacity-100"
      style={{ backgroundColor: veilColor }}
    />
  );
}
