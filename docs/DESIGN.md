---
owns:
  - styles.css
  - scripts/contrast.mjs
status: current
---

# genki — Design System (`DESIGN.md`)

Apple-native, calm, zero-dependency phone-first PWA design contract (`390×844` primary, `320×568` floor). Uses a low-glare **Warm Stone & Slate Blue** palette, four-theme WCAG contrast floors (`scripts/check.mjs`), offline-only discipline (no in-app AI, no Coach cards), and Today/Settings layout stability.

## 1. Palette & Contrast Floors

All four modes (Light, Dark, Light High-Contrast, Dark High-Contrast) are checked by the contrast tests in `scripts/check.mjs`:
- **Canvas & Surfaces:** Warm Stone `#f3f1ec` / `#fdfcf9` / `#e7e4dc` (Light); Matte Warm Charcoal `#151618` / `#1f2125` / `#2b2e33` (Dark); high-contrast deepens ink/muted to `>= 10:1` and edges to `>= 3:1`.
- **Accents:** Calm Nordic Slate Blue `--accent` (`#2e5984` / `#82b0df`) plus muted harmonious macro tones (`--protein` slate blue, `--carbs` warm amber-bronze, `--fat` eucalyptus teal) meeting `>= 4.5:1` (`>= 7:1` in high-contrast).
- **Liquid Glass Chrome:** Floating 4-tab capsule and sticky header use `backdrop-filter: saturate(180%) blur(24px)` with `1px` specular inner top highlight (`--glass-highlight`), switching to 95%-opaque solid-bordered surfaces in `[data-contrast="more"]`.

## 2. Typography & Tabular Numerals

- **Font stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, sans-serif`.
- **Tabular numerals:** `font-variant-numeric: tabular-nums` on every weight (`lb`/`kg`), calorie/macro readout, set/rep row, rest timer countdown and split table.
- **Input floor:** `>= 16px` (`17px` in `.lift-in input`) so iOS Safari never auto-zooms while logging sets or meals.

## 3. Native iOS Chrome, Sheets & Motion

- **Floating 4-Tab Capsule:** Translucent Liquid Glass pill bar with active `--accent-soft` capsule highlight and `>= 44px` tap targets.
- **Rest Timer & Undo Bar:** Both float above the tab capsule. Inside an open dialog, Undo sits 16px above the bottom safe area so it stays reachable.
- **Paired fields** have a 12px gap between columns (16px for weigh-ins). Align fields at the top when a hint is present and at the bottom otherwise.
- **Bottom Sheets (`#data-dialog`, `#panel-dialog`):** `28px` top radii, centered grabber pill, `@starting-style` + `transition-behavior: allow-discrete` spring slide-up/down, and blurred backdrop.
- **View Transitions & Springs:** `document.startViewTransition()` on tab switches with pinned header and tab bar; CSS `linear()` springs (`--spring-snappy`) on buttons, drop-set chevrons, and tap feedback; complete `@media (prefers-reduced-motion: reduce)` disablement.

## 4. Layout & Domain Guardrails

- **Never alter Today or Settings layout structure without explicit owner approval.**
- Clip the daily reminder’s decorative contours to the card and anchor them to its right edge to prevent horizontal overflow at 320px.
- Allow larger text to wrap controls and stack paired fields. Keep the last field, Undo and the timer clear of the full tab bar, including when it spans two rows.
- Keep `genki` 100% free of in-app AI (reviews run offline via `/genki-review`).
- Never hand-edit `foods/*.json`; strict CSP (`script-src 'self'`).
