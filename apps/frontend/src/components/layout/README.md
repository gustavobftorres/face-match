# Layout Shells

## Purpose
Minimal Portuguese application framing providing clean sticky headers, cross-subdomain transition choreography, and footer horizons.

## Components
- `domain-transition.tsx`: Provides `DomainTransitionOverlay`, `navigateWithTransition`, and `prefetchOrigin` for zero-flash, canvas-tinted transitions between the Business Hub and Client Subdomains.
- `header.tsx`: Legacy single-row navigation bar.
- `mobile-nav.tsx`: Legacy floating centered mobile dock.
- `app-shell.tsx`: Legacy full-width outer viewport wrapper terminated by `<WaveHorizon />`.
