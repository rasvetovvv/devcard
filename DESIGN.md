# Design

## Overview

DevCard uses a bright creator-tech visual system: a pure white stage, cobalt as the brand anchor, sharp green and coral accents for creator energy, and compact product UI patterns for repeat editing. The mood phrase is "electric maker desk: polished tools, bright status lights, and a public profile ready to ship."

## Color

Use OKLCH tokens in CSS.

- `--bg`: `oklch(1 0 0)` for the main page background.
- `--surface`: `oklch(0.974 0.007 255)` for panels and editor areas.
- `--surface-strong`: `oklch(0.935 0.020 255)` for secondary bands and table headers.
- `--ink`: `oklch(0.170 0.035 260)` for primary text.
- `--muted`: `oklch(0.425 0.035 260)` for secondary text.
- `--primary`: `oklch(0.600 0.180 256)` for primary actions and selected states.
- `--primary-dark`: `oklch(0.360 0.160 256)` for dark brand fills.
- `--accent`: `oklch(0.620 0.170 145)` for success/creator highlights.
- `--coral`: `oklch(0.620 0.200 28)` for pricing, warnings, and promotional emphasis.
- `--yellow`: `oklch(0.900 0.140 95)` for pale badges with dark text.
- `--danger`: `oklch(0.560 0.210 25)` for destructive actions.

## Typography

Use a single UI-focused sans stack: Inter when available, then system fonts. Keep product screens on fixed rem sizes. Landing headings may be large but must stay readable and never overflow on mobile.

## Components

- Buttons use one shared radius and state vocabulary.
- Cards are reserved for actual repeated objects: public profile previews, project entries, pricing rows, and admin rows.
- Forms use clear labels, compact helper text, visible validation, and stable control heights.
- Tables and admin lists favor density, predictable scanning, and obvious publish/ban actions.
- QR codes are framed as share assets, not decoration.

## Layout

The product has four primary surfaces:

- Landing at `/` with a full-bleed product scene and direct calls to create or open in Telegram.
- Authenticated editor at `/app` with form editing and live public-card preview.
- Telegram Mini App at `/mini` with automatic Telegram init data login and mobile-first editing.
- Admin at `/admin` with overview metrics, users, cards, and moderation controls.

## Motion

Use short state transitions between 150ms and 220ms. Motion should clarify hover, save, publish, and loading states. Respect `prefers-reduced-motion`.
