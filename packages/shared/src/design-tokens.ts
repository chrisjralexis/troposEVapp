// Tropos design language (Phase 6.6): the palette the four applications already use, given semantic names.
// It records the Claude Design direction; it does not change it. Driver (apps/driver/src/theme.ts) and Transition
// (apps/transition/src/styles.css :root) are checked against these values by packages/shared/test/design-tokens.test.ts,
// so a colour cannot drift in one app silently. Energy and Operations use the same values inline (from the original
// design files); new code there should take them from here. Documented in docs/handbook/14-design-language.md.
//
// Contrast: every `text*` token is at least 4.5:1 on `surface` and `card` (WCAG 2.2 AA, normal text), except
// `textOnDark*`, which are for dark teal surfaces. The test checks this.

export const tokens = {
  color: {
    // Surfaces
    surface: '#F6F5F2', // page background (all apps)
    card: '#FFFFFF',
    cardMuted: '#FBFAF8',
    line: '#E4E2DD', // borders and dividers
    lineStrong: '#D8D5CF', // control borders
    // Text
    text: '#14151A', // ink
    textSecondary: '#54576A',
    textMuted: '#5F6270',
    textFaint: '#666A77', // smallest acceptable on light surfaces
    textOnDark: '#F6F5F2',
    textOnDarkMuted: '#A9C6C5',
    // Brand
    brand: '#174C4F', // teal: primary actions, selected states
    brandDeep: '#0E2E30', // hero and dark panels
    brandAccent: '#2A6467', // focus rings, links on light, borders on dark
    energy: '#E3E52C', // lime: energy accent, never for text on light surfaces
    // Status (foreground for text, background for panels)
    successText: '#0A6E55',
    successBg: '#E6F4F0',
    warningText: '#7A5510',
    warningBg: '#FCF3E2',
    dangerText: '#9A2D22',
    dangerBg: '#FBEDEA',
    infoText: '#2B4171',
    infoBg: '#EAEEF7',
  },
  font: { body: 'Archivo', mono: 'JetBrains Mono' },
  radius: { sm: 8, md: 12, lg: 14, xl: 16, pill: 999 },
  /** Minimum interactive target (WCAG 2.2 2.5.8 asks for 24 px; Tropos uses 36 px on the web, 44 px in Driver). */
  target: { web: 36, touch: 44 },
  /** Breakpoints the QA sweep checks (docs/qa/ux-audit.md). */
  widths: [320, 375, 390, 430, 768, 1024, 1440, 1920],
} as const;

/** WCAG relative-luminance contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
