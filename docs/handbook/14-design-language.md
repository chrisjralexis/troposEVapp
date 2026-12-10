# 14 · Tropos design language

**What this is.** The visual rules shared by Driver, Operations, Energy, Transition and the Experience Centre. It is the Tropos design system: it writes down the direction of the original design prototypes that the applications already follow; it is not a redesign.

**Source of truth:** `packages/shared/src/design-tokens.ts`.
- `services/core-api/test/design-tokens.test.ts` keeps Driver's `theme.ts` and Transition's `:root` variables equal to it.
- The same test checks text contrast.
- Energy and Operations repeat the same values inline, from the original design files. New code there should import `tokens` instead.

## 1 · Colour

| Role | Token | Value | Use |
|---|---|---|---|
| Page | `surface` | `#F6F5F2` | Warm neutral background in every app |
| Card | `card` / `cardMuted` | `#FFFFFF` / `#FBFAF8` | Panels, sheets |
| Lines | `line` / `lineStrong` | `#E4E2DD` / `#D8D5CF` | Dividers / control borders |
| Text | `text`, `textSecondary`, `textMuted`, `textFaint` | `#14151A` … `#666A77` | All ≥ 4.5:1 on page and card |
| Text on dark | `textOnDark`, `textOnDarkMuted` | `#F6F5F2`, `#A9C6C5` | Only on `brandDeep` and darker teal |
| Brand | `brand`, `brandDeep`, `brandAccent` | `#174C4F`, `#0E2E30`, `#2A6467` | Primary action, hero, focus ring |
| Energy accent | `energy` | `#E3E52C` | Lime marks and dots; **never text on a light surface** (1.3:1) |
| Status | `successText/Bg`, `warningText/Bg`, `dangerText/Bg`, `infoText/Bg` | see the file | Text colour on its own background ≥ 4.5:1 |

**Status is never colour alone.** Every status also carries a word, for example LIVE, SIMULATED, UNDER REVIEW or "—".

## 2 · Type, shape and spacing

- **Fonts:**
  - Archivo for the interface;
  - JetBrains Mono for identifiers, meter values and status labels (uppercase, tracked).
- **Radii:** 8 (controls), 12 (cards), 14 (main panels), 16 (sheets), 999 (pills).
- **Targets:**
  - at least 36 px on the web and 44 px in Driver;
  - WCAG 2.2 §2.5.8 asks for 24 px.

## 3 · Behaviour patterns

| Pattern | Rule | Where implemented |
|---|---|---|
| Unknown value | "—", never 0 or a sample figure (ADR-0008) | all apps |
| Loading | `role="status"`, names what is loading | Transition `Pending`, Energy template, Operations notice |
| Load failure | An alert that says what could not be loaded, in plain words (`failureText` in `@tropos/api-client`), with Try again | all web apps (Phase 6.6, D66-15) |
| Action failure | The server's specific message for 400/409/422 (for example "already decided"); otherwise `failureText` | Operations `apiError` |
| Sensitive actions while data refreshes | Paused, with "Updating…" (Phase 6.5/6.6) | Operations |
| Unavailable action | Disabled, with the reason as an accessible description, never a dead-end button | Operations Export CSV (D66-09) |
| Wide tables | Scroll inside a focusable region; the page itself never scrolls sideways (320 px and up) | Transition `.table-scroll` (D66-12); checked by the QA sweep |
| Focus | 2 px outline in `brandAccent` (or `#2B54D8` in Operations) with offset | all web apps |
| Headings | One visible heading per screen; screen-reader heading role in Driver (`accessibilityRole="header"`) | checked by the QA sweep |

## 4 · Checks

- `tests/e2e/qa-sweep.spec.ts` visits every screen at phone and desktop width, or at all eight widths with `QA_SWEEP_WIDTHS`. It fails on any of:
  - an error;
  - a failed request;
  - page overflow;
  - a missing heading;
  - a serious or critical axe violation (WCAG 2.0, 2.1 and 2.2, A and AA).
- The CI job "cross-browser" runs the same sweep on Firefox, WebKit and mobile emulation.
- **Automated checks do not establish WCAG conformance.** The manual checks still to do are in [docs/qa/ux-audit.md](../qa/ux-audit.md).
