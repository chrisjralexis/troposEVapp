// Tropos design tokens — the single source for brand colour, type and shape
// across Driver (React Native), Operations (web) and Energy (web).
//
// Values are taken 1:1 from the original Tropos design prototypes (Driver, Operations,
// Foundations). Do NOT invent new hues here; add semantic aliases instead.
// Apps share tokens, not components: mobile and web keep their own primitives.

export const palette = {
  // Brand teal
  teal950: '#0A2527',
  teal900: '#0E2E30',
  teal850: '#0F3B3E',
  teal800: '#10393B',
  teal700: '#0E3336',
  teal600: '#174C4F',
  teal500: '#2A6467',
  teal300: '#A9C6C5', // lightened from #8FB3B2 for WCAG AA on teal (Phase 5.1, A-25)
  teal100: '#E7F0EE',
  teal50: '#F1F5F3',
  // Energy accent
  lime: '#E3E52C',
  // Neutrals (warm)
  ink: '#14151A',
  ink900: '#101116',
  slate600: '#54576A',
  slate500: '#5F6270', // darkened from #6B6E7A for WCAG AA on warm greys (Phase 5.1, A-25)
  slate400: '#8C909E',
  slate300: '#9A9DA8',
  stone300: '#C9C6BE',
  stone200: '#D8D5CF',
  stone150: '#E4E2DD',
  stone100: '#EFEDE8',
  stone75: '#F3F1EC',
  stone50: '#F6F5F2',
  paper: '#FBFAF8',
  white: '#FFFFFF',
  // Status
  green600: '#0E8F6E',
  green700: '#0A6E55',
  green50: '#E6F4F0',
  amber500: '#E8A93B',
  amber600: '#B4700A',
  amber800: '#7A4E06',
  amber50: '#FDF6E7',
  red600: '#C13B2E',
  red800: '#8E2B20',
  red50: '#FDF1EF',
  blue600: '#2B54D8',
  blue50: '#EEF1FE',
  gov600: '#3D5A98',
  gov800: '#2B4171',
  gov50: '#EAEEF7',
} as const;

/** Semantic roles — prefer these in new UI. */
export const semantic = {
  bg: palette.stone50,
  surface: palette.white,
  surfaceSubtle: palette.paper,
  border: palette.stone150,
  borderStrong: palette.stone200,
  divider: palette.stone100,
  text: palette.ink,
  textSecondary: palette.slate600,
  textMuted: palette.slate500,
  textFaint: palette.slate400,
  primary: palette.teal600,
  primaryHover: palette.teal700,
  primaryInk: palette.white,
  accent: palette.lime,
  focusRing: palette.teal500,
  darkBg: palette.teal900,
  darkBgDeep: palette.teal950,
  textOnDark: palette.stone50,
} as const;

/** Status colours: [background, foreground, dot]. */
export const status = {
  ok: { bg: palette.green50, fg: palette.green700, dot: palette.green600 },
  warn: { bg: palette.amber50, fg: palette.amber800, dot: palette.amber600 },
  danger: { bg: palette.red50, fg: palette.red800, dot: palette.red600 },
  info: { bg: palette.blue50, fg: palette.blue600, dot: palette.blue600 },
  neutral: { bg: palette.stone75, fg: palette.slate600, dot: palette.slate300 },
} as const;

/**
 * Data-provenance colours. Every figure shown in Tropos carries one of these
 * sources (see @tropos/shared ValueSource) so users can tell measured readings
 * from estimates.
 */
export const provenance = {
  measured: status.ok,
  reported: status.info,
  calculated: status.neutral,
  estimated: status.warn,
  unavailable: { bg: palette.stone75, fg: palette.slate500, dot: palette.stone300 },
} as const;

export const networks = {
  reap: { color: palette.teal600, tint: '#E7EEEE', deep: palette.teal700 },
  green: { color: palette.green600, tint: palette.green50, deep: palette.green700 },
  gog: { color: palette.gov600, tint: palette.gov50, deep: palette.gov800 },
} as const;

export const typography = {
  family: {
    sans: 'Archivo',
    mono: 'JetBrains Mono',
    sansStack: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif",
    monoStack: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
  /** px sizes used by the prototypes. */
  size: { micro: 10, caption: 11, small: 12, body: 14, bodyLg: 15, title: 17, h3: 20, h2: 24, h1: 30, display: 40 },
} as const;

export const radii = { xs: 4, sm: 8, md: 12, lg: 14, xl: 16, xxl: 22, pill: 999 } as const;
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const breakpoints = { phone: 390, tablet: 768, desktop: 1100, wide: 1440 } as const;
/** WCAG 2.2 AA minimum touch/pointer target. */
export const minTarget = 44;

/** Flatten tokens to CSS custom properties for web apps. */
export function toCssVariables(): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(palette)) lines.push(`--tp-${k}: ${v};`);
  for (const [k, v] of Object.entries(semantic)) lines.push(`--tp-${k}: ${v};`);
  for (const [k, v] of Object.entries(radii)) lines.push(`--tp-radius-${k}: ${v}px;`);
  lines.push(`--tp-font-sans: ${typography.family.sansStack};`);
  lines.push(`--tp-font-mono: ${typography.family.monoStack};`);
  return `:root {\n  ${lines.join('\n  ')}\n}`;
}
