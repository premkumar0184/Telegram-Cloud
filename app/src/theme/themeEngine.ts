import { getDefaultPalette } from './presets';

// ── Theme Engine ────────────────────────────────────────────────────
// Core types and runtime utilities for the custom theme system.

export interface ThemeColorPalette {
  bg: string;
  surface: string;
  primary: string;
  secondary: string;
  text: string;
  subtext: string;
  border: string;
  hover: string;
}

export interface CustomTheme {
  id: string;
  name: string;
  isDark: boolean;
  palette: ThemeColorPalette;
  isBuiltin?: boolean;
}

const STYLE_ID = 'dynamic-theme';
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
const hexByte = (v: number) => Math.round(clamp(v, 255)).toString(16).padStart(2, '0');
const toHexRgb = (r: number, g: number, b: number) => `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;

function parseHex(color: string): [number, number, number] | null {
  const raw = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!raw) return null;
  const value = raw.length === 3 ? raw.replace(/./g, c => c + c) : raw;
  return [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16)) as [number, number, number];
}

function parseCssColor(color: string): [number, number, number, number] | null {
  const hex = parseHex(color);
  if (hex) return [hex[0], hex[1], hex[2], 1];
  const rgb = color.trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (!rgb) return null;
  const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
  const alphaRaw = rgb[4];
  const alpha = alphaRaw === undefined ? 1 : Number.parseFloat(alphaRaw) / (alphaRaw.endsWith('%') ? 100 : 1);
  if (![r, g, b, alpha].every(Number.isFinite)) return null;
  return [clamp(r, 255), clamp(g, 255), clamp(b, 255), clamp(alpha, 1)];
}

export function toColorPickerHex(color: string, fallback = '#888888'): string {
  const parsed = parseCssColor(color);
  return parsed ? toHexRgb(parsed[0], parsed[1], parsed[2]) : fallback;
}

function compositeHex(foreground: string, background: string): string | null {
  const fg = parseCssColor(foreground);
  const bg = parseHex(background);
  if (!fg || !bg) return null;
  const a = fg[3];
  return toHexRgb(fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a));
}

function relativeLuminance(color: string): number | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const linear = rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  if (foregroundLuminance === null || backgroundLuminance === null) return 1;
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function accessibleText(preferred: string, backgrounds: string[], minimum = 4.5): string {
  if (backgrounds.every(background => contrastRatio(compositeHex(preferred, background) ?? preferred, background) >= minimum)) return preferred;
  const candidates = ['#ffffff', '#000000', '#101114'];
  const passing = candidates.find(candidate => backgrounds.every(background => contrastRatio(candidate, background) >= minimum));
  if (passing) return passing;
  return candidates.sort((left, right) => (
    Math.min(...backgrounds.map(background => contrastRatio(right, background)))
      - Math.min(...backgrounds.map(background => contrastRatio(left, background)))
  ))[0];
}

function safeHoverColor(hover: string, textColor: string, backgrounds: string[]): string {
  const parsed = parseCssColor(hover);
  if (!parsed) return hover;
  const [r, g, b, a] = parsed;
  const rgba = (alpha: number) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
  const ok = (candidate: string) => backgrounds.every(bg => {
    const comp = compositeHex(candidate, bg);
    return !comp || contrastRatio(textColor, comp) >= 4.5;
  });
  if (a <= 0.12 && ok(hover)) return hover;
  for (const alpha of [0.12, 0.08, 0.06, 0.04, 0]) {
    const candidate = rgba(alpha);
    if (ok(candidate)) return candidate;
  }
  return rgba(Math.min(a, 0.04));
}

function safeDerivedMix(base: string, target: string, weightA: number, textColor: string, fallbackCss: string): { hex: string; css: string } {
  const primary = mixHex(base, target, weightA) ?? base;
  if (contrastRatio(textColor, primary) >= 4.5) return { hex: primary, css: fallbackCss };
  const pole = contrastRatio('#ffffff', textColor) >= contrastRatio('#000000', textColor) ? '#ffffff' : '#000000';
  for (let w = weightA; w >= 0; w -= 0.08) {
    const candidate = mixHex(base, pole, Math.max(0, w));
    if (candidate && contrastRatio(textColor, candidate) >= 4.5) return { hex: candidate, css: candidate };
  }
  return { hex: pole, css: pole };
}

function resolvePalette(palette: ThemeColorPalette, isDark?: boolean) {
  const dark = isDark ?? ((relativeLuminance(compositeHex(palette.bg, '#808080') ?? '') ?? 0) < 0.25);
  const pole = dark ? '#101114' : '#ffffff';
  const defaults = getDefaultPalette(dark);
  const p = { ...defaults };
  for (const k of Object.keys(defaults) as (keyof ThemeColorPalette)[]) {
    const trimmed = palette[k].trim();
    if (!/[;{}\r\n]/.test(trimmed) && parseCssColor(trimmed)) p[k] = trimmed;
  }
  const bgHex = compositeHex(p.bg, pole) ?? defaults.bg;
  const surfaceHex = compositeHex(p.surface, pole) ?? defaults.surface;
  const text = accessibleText(p.text, [bgHex, surfaceHex]);
  const subtext = accessibleText(p.subtext, [bgHex, surfaceHex]);
  // Translucent legacy borders describe quiet surface separators, not text or
  // focus indicators. Preserve those overlays rather than treating an rgba
  // value as failed hex parsing and turning every separator solid white.
  const border = !parseHex(p.border) || contrastRatio(p.border, surfaceHex) >= 3
    ? p.border
    : accessibleText(p.border, [surfaceHex], 3);
  const textHex = compositeHex(text, surfaceHex) ?? defaults.text;
  const hover = safeHoverColor(p.hover, textHex, [bgHex, surfaceHex]);
  return { p: { ...p, text, subtext, border, hover }, bgHex, surfaceHex, textHex };
}

export function ensureAccessiblePalette(palette: ThemeColorPalette, isDark?: boolean): ThemeColorPalette {
  return resolvePalette(palette, isDark).p;
}

function contrastText(color: string, backdrop = '#101114'): string {
  const resolved = compositeHex(color, backdrop);
  if (!resolved) return '#ffffff';
  const dark = contrastRatio('#07141b', resolved);
  const light = contrastRatio('#ffffff', resolved);
  // Mid-tone accents can fall in the gap between off-black and white.
  // Pure black closes that gap without changing the user's saved accent.
  if (Math.max(dark, light) < 4.5) return '#000000';
  return dark > light ? '#07141b' : '#ffffff';
}

function mixHex(a: string, b: string, weightA: number): string | null {
  const rgbA = parseHex(a);
  const rgbB = parseHex(b);
  if (!rgbA || !rgbB) return null;
  const weightB = 1 - weightA;
  return toHexRgb(rgbA[0] * weightA + rgbB[0] * weightB, rgbA[1] * weightA + rgbB[1] * weightB, rgbA[2] * weightA + rgbB[2] * weightB);
}

function ensureHueContrast(
  color: string,
  backgrounds: string[],
  isDark: boolean,
  minimum = 4.5,
  tintOver?: string,
): string {
  const passes = (candidate: string) =>
    backgrounds.every((background) => contrastRatio(candidate, background) >= minimum)
    && (!tintOver || contrastRatio(candidate, mixHex(candidate, tintOver, 0.2) ?? tintOver) >= minimum);
  if (passes(color)) return color;
  const preferred = isDark ? '#ffffff' : '#000000';
  const alternate = isDark ? '#000000' : '#ffffff';
  const minContrast = (candidate: string) =>
    Math.min(...backgrounds.map((background) => contrastRatio(candidate, background)));
  const target = passes(preferred) || (!passes(alternate) && minContrast(preferred) >= minContrast(alternate))
    ? preferred
    : alternate;
  for (let step = 1; step <= 20; step++) {
    const candidate = mixHex(color, target, 1 - step * 0.05);
    if (candidate && passes(candidate)) {
      return candidate;
    }
  }
  return target;
}

/**
 * Inject a `<style>` block that overrides the @theme CSS variables,
 * and toggle the .dark/.light class on <html>.
 */
export function applyTheme(theme: CustomTheme): void {
  const root = document.documentElement;
  root.classList.add('custom-theme');
  root.classList.toggle('dark', theme.isDark);
  root.classList.toggle('light', !theme.isDark);

  // Build CSS variable overrides
  const { p, bgHex, surfaceHex, textHex } = resolvePalette(theme.palette, theme.isDark);
  const subtextHex = compositeHex(p.subtext, surfaceHex)!;
  const primaryHex = compositeHex(p.primary, surfaceHex)!;
  const accentContrast = contrastText(p.primary, surfaceHex);
  const sidebarSurface = mixHex(surfaceHex, bgHex, 0.9) ?? surfaceHex;
  const raised = safeDerivedMix(surfaceHex, textHex, 0.94, textHex, `color-mix(in srgb, ${p.surface} 94%, ${p.text})`);
  const sunken = safeDerivedMix(bgHex, '#000000', 0.88, textHex, `color-mix(in srgb, ${p.bg} 88%, #000000)`);
  const accentHover = safeDerivedMix(primaryHex, textHex, 0.86, accentContrast, `color-mix(in srgb, ${p.primary} 86%, ${p.text})`);
  const raisedSurface = raised.hex;
  const sunkenSurface = sunken.hex;
  const headerSurface = mixHex(sunkenSurface, raisedSurface, 0.25) ?? raisedSurface;
  const safeHover = safeHoverColor(p.hover, textHex, [bgHex, surfaceHex, sidebarSurface, raisedSurface, sunkenSurface, headerSurface]);
  root.dataset.themeContrastAdjusted = p.text !== theme.palette.text || p.subtext !== theme.palette.subtext || p.border !== theme.palette.border || safeHover !== theme.palette.hover ? 'true' : 'false';
  const hoverOver = (b: string) => compositeHex(safeHover, b) ?? b;
  const raisedHover = hoverOver(raisedSurface);
  const raisedDoubleHover = hoverOver(raisedHover);
  const headerHover = hoverOver(headerSurface);
  const bgHover = hoverOver(bgHex);
  const surfaceHover = hoverOver(surfaceHex);
  const sidebarHover = hoverOver(sidebarSurface);
  const surfaceBackgrounds = [bgHex, surfaceHex, raisedSurface, sunkenSurface, headerSurface, raisedHover, headerHover];
  const interactiveBackgrounds = [
    ...surfaceBackgrounds,
    sidebarSurface,
    bgHover,
    surfaceHover,
    sidebarHover,
    ...[bgHex, surfaceHex, sidebarSurface, raisedSurface, headerSurface].map(b => mixHex(primaryHex, b, 0.12) ?? b),
  ];
  const secondaryText = ensureHueContrast(subtextHex, interactiveBackgrounds, theme.isDark);
  const accentText = ensureHueContrast(
    primaryHex,
    [...interactiveBackgrounds, mixHex(primaryHex, sidebarSurface, 0.21) ?? sidebarSurface],
    theme.isDark,
  );
  const tertiaryText = ensureHueContrast(
    mixHex(subtextHex, surfaceHex, 0.85) ?? subtextHex,
    interactiveBackgrounds,
    theme.isDark,
  );
  const semanticBgs = [...interactiveBackgrounds, raisedDoubleHover];
  const preferLightSemantic = contrastRatio('#ffffff', sidebarSurface) >= contrastRatio('#000000', sidebarSurface);
  const sem = (d: string, l: string) => ensureHueContrast(preferLightSemantic ? d : l, semanticBgs, theme.isDark, 4.5, sidebarSurface);
  const dangerText = sem('#ef6a72', '#a82e38');
  const warningText = sem('#e6a64c', '#87550a');
  const successText = sem('#45c486', '#116d43');
  const tintBgs = [bgHex, surfaceHex, sidebarSurface, raisedSurface, sunkenSurface, raisedHover, surfaceHover];
  const oppPole = contrastRatio('#ffffff', textHex) >= contrastRatio('#000000', textHex) ? '#ffffff' : '#000000';
  const tintSafeWith = (bgs: string[], fg: string, w: number) => bgs.every(b => contrastRatio(textHex, mixHex(fg, b, w) ?? b) >= 4.6);
  const tintSafe = [dangerText, warningText, successText].every(h => tintSafeWith(tintBgs, h, 0.1));
  const dangerHoverSafe = tintSafeWith([bgHex, surfaceHex, sidebarSurface, raisedSurface, sunkenSurface, surfaceHover], dangerText, 0.2);
  const selectedSafe = tintSafeWith(tintBgs, primaryHex, 0.12);
  let viewerOverlayCss = '';
  if (theme.isDark && contrastRatio(primaryHex, '#101114') < 3) {
    const viewerAccent = ensureHueContrast(primaryHex, ['#050608', '#101114'], true);
    const viewerContrast = contrastText(viewerAccent, '#101114');
    viewerOverlayCss = `\n:root.custom-theme .viewer-overlay{--color-app-accent:${viewerAccent};--color-app-accent-text:${viewerAccent};--color-app-accent-contrast:${viewerContrast};--color-telegram-primary:${viewerAccent};}`;
  }
  const css = `:root.custom-theme {
  --color-app-canvas: ${p.bg};
  --color-app-sidebar: color-mix(in srgb, ${p.surface} 90%, ${p.bg});
  --color-app-surface: ${p.surface};
  --color-app-surface-raised: ${raised.css};
  --color-app-surface-sunken: ${sunken.css};
  --color-app-accent: ${p.primary};
  --color-app-accent-text: ${accentText};
  --color-app-accent-hover: ${accentHover.css};
  --color-app-accent-soft: color-mix(in srgb, ${p.primary} 15%, transparent);
  --color-app-accent-contrast: ${accentContrast};
  --color-app-text: ${p.text};
  --color-app-text-secondary: ${secondaryText};
  --color-app-text-tertiary: ${tertiaryText};
  --color-app-success: ${successText};
  --color-app-warning: ${warningText};
  --color-app-warning-soft: color-mix(in srgb, ${warningText} 14%, transparent);
  --color-app-danger: ${dangerText};
  --color-app-border-subtle: color-mix(in srgb, ${p.border} 62%, transparent);
  --color-app-border: ${p.border};
  --color-app-border-strong: color-mix(in srgb, ${p.border} 72%, ${p.text});
  --color-app-hover: ${safeHover};
  --color-app-selected: color-mix(in srgb, ${selectedSafe ? `${p.primary} 12%` : `${oppPole} 10%`}, transparent);
  --color-app-overlay: rgba(6, 7, 10, ${theme.isDark ? '0.66' : '0.42'});
  --color-telegram-bg: ${p.bg};
  --color-telegram-surface: ${p.surface};
  --color-telegram-primary: ${p.primary};
  --color-telegram-secondary: ${p.secondary};
  --color-telegram-text: ${p.text};
  --color-telegram-subtext: ${secondaryText};
  --color-telegram-border: ${p.border};
  --color-telegram-hover: ${safeHover};
  --color-telegram-glass-bg: ${theme.isDark ? p.surface : '#ffffff'};
  --color-telegram-glass-border: ${theme.isDark ? '#ffffff' : '#000000'};
}${tintSafe ? '' : `\n:root.custom-theme :is(.bg-app-danger\\/10,.bg-app-warning\\/10,.bg-app-success\\/10){background-color:color-mix(in srgb,${oppPole} 8%,transparent)}`}${dangerHoverSafe ? '' : `\n:root.custom-theme .hover\\:bg-app-danger\\/20:hover{background-color:color-mix(in srgb,${oppPole} 8%,transparent)}`}${viewerOverlayCss}`;

  // Replace or create the style element
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

/**
 * Remove the injected style block so the base @theme values take effect.
 */
export function removeCustomTheme(): void {
  document.documentElement.classList.remove('custom-theme');
  delete document.documentElement.dataset.themeContrastAdjusted;
  const el = document.getElementById(STYLE_ID);
  if (el) el.remove();
}

/** Generate a unique ID for user-created themes. */
export function generateThemeId(): string {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
