// Phase 6.6 (repository-wide check, kept here because this suite has Node file access): the design tokens are the palette the apps already use; this keeps Driver and Transition in step with
// them and keeps every text token readable (WCAG 2.2 AA 4.5:1 for normal text).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, tokens } from '@tropos/shared';

const root = new URL('../../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');

describe('design tokens', () => {
  it('every light-surface text token meets 4.5:1 on surface and card; on-dark tokens meet it on the dark brand', () => {
    const c = tokens.color;
    for (const k of ['text', 'textSecondary', 'textMuted', 'textFaint', 'successText', 'warningText', 'dangerText', 'infoText', 'brand', 'brandAccent'] as const) {
      expect(contrastRatio(c[k], c.surface), k).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c[k], c.card), k).toBeGreaterThanOrEqual(4.5);
    }
    for (const [fg, bg] of [['successText', 'successBg'], ['warningText', 'warningBg'], ['dangerText', 'dangerBg'], ['infoText', 'infoBg']] as const) expect(contrastRatio(c[fg], c[bg]), fg).toBeGreaterThanOrEqual(4.5);
    for (const k of ['textOnDark', 'textOnDarkMuted'] as const) expect(contrastRatio(c[k], c.brandDeep), k).toBeGreaterThanOrEqual(4.5);
  });

  it('Driver theme uses the same values', () => {
    const t = read('apps/driver/src/theme.ts');
    const v = (k: string) => new RegExp(`\\b${k}: '([^']+)'`).exec(t)?.[1];
    expect({ surface: v('screenBg'), card: v('cardBg'), line: v('border'), text: v('textPrimary'), textMuted: v('textMuted'), textFaint: v('textFaint'), brand: v('teal'), brandDeep: v('tealDeep'), energy: v('lime'), successText: v('successText'), dangerText: v('dangerInk'), textOnDarkMuted: v('textOnDarkMuted') })
      .toEqual({ surface: tokens.color.surface, card: tokens.color.card, line: tokens.color.line, text: tokens.color.text, textMuted: tokens.color.textMuted, textFaint: tokens.color.textFaint, brand: tokens.color.brand, brandDeep: tokens.color.brandDeep, energy: tokens.color.energy, successText: tokens.color.successText, dangerText: tokens.color.dangerText, textOnDarkMuted: tokens.color.textOnDarkMuted });
  });

  it('Transition :root uses the same values', () => {
    const css = read('apps/transition/src/styles.css');
    const v = (k: string) => new RegExp(`--${k}:(#[0-9A-Fa-f]{3,6})`).exec(css)?.[1]?.toUpperCase();
    expect({ ink: v('ink'), muted: v('muted'), line: v('line'), surface: v('surface'), accent: v('accent') })
      .toEqual({ ink: tokens.color.text, muted: tokens.color.textMuted, line: tokens.color.line, surface: tokens.color.surface, accent: tokens.color.brandAccent });
  });
});
