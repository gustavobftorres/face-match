# Layout Shells

## Purpose
Minimal Portuguese application framing providing clean sticky headers, cross-subdomain transition choreography, and footer horizons.

## Components
- `domain-transition.ts`: Provides `navigateWithTransition`, `prefetchOrigin`, and `subscribeToTransitions` for zero-flash, canvas-tinted transitions between the Business Hub and Client Subdomains.
- `domain-transition-overlay.tsx`: `DomainTransitionOverlay`, the canvas-tinted veil that subscribes to transitions and clears on `pageshow`. Kept separate so component files only export components (React Fast Refresh).
- `lazy-toaster.tsx`: `LazyToaster`, defers loading the `sonner` toast container off the initial entry bundle.
