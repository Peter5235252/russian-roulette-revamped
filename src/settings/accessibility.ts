/**
 * Accessibility & comfort settings (gore, screen shake, colorblind, subtitles).
 *
 * Persisted in localStorage under `rr_accessibility_v1`, live-applied (subscribers
 * are notified synchronously; non-React code reads through the getters each use).
 *
 * Exported API
 * ------------
 * Types:   GoreLevel ('off'|'low'|'normal'|'high'), ShakeLevel (same),
 *          ColorblindMode ('off'|'deuteranopia'|'protanopia'|'tritanopia'),
 *          SubtitleSpeed ('slow'|'normal'|'fast'), SubtitleSize ('small'|'medium'|'large'),
 *          ComfortPreset ('minimal'|'low'|'default'|'intense'), AccessibilitySettings.
 * State:   getAccessibility(): AccessibilitySettings
 *          setAccessibility(patch: Partial<AccessibilitySettings>): void
 *          subscribeAccessibility(fn): () => void   (returns unsubscribe)
 *          useAccessibility(): AccessibilitySettings (React hook)
 *          resetAccessibility(): void
 * Presets: COMFORT_PRESETS, applyComfortPreset(p), getActiveComfortPreset(s?) -> preset | 'custom'
 * Gore:    getGoreScale(): number   0 / 0.4 / 1 / 1.7; ALSO 0 when the legacy
 *                                   controller `bloodEffectsEnabled` flag is false.
 *          isGoreEnabled(): boolean
 * Shake:   getShakeScale(): number  0 / 0.4 / 1 / 1.6 (camera shake, recoil kick, CSS shake)
 * Subtitles: getSubtitleDurationScale(): number  1.5 / 1 / 0.65 (multiply cue durationMs by this)
 *          getSubtitleFontSizePx(): number       (12 / 14 / 18, desktop base)
 * Colorblind: getLiveBlankPalette(mode?) -> { live, blank, liveBg, blankBg } CSS colours
 *          useLiveBlankPalette(): same, reactive
 *          LIVE_GLYPH '●' / BLANK_GLYPH '○' non-colour shape cues (always shown in HUD).
 * The module also mirrors state to <html data-colorblind="..." data-gore="..."> and the
 * CSS custom property `--shake-scale` so CSS can react without React.
 */
import { useEffect, useState } from 'react';
import { getControllerSettings } from '../controller';

export type GoreLevel = 'off' | 'low' | 'normal' | 'high';
export type ShakeLevel = 'off' | 'low' | 'normal' | 'high';
export type ColorblindMode = 'off' | 'deuteranopia' | 'protanopia' | 'tritanopia';
export type SubtitleSpeed = 'slow' | 'normal' | 'fast';
export type SubtitleSize = 'small' | 'medium' | 'large';
export type ComfortPreset = 'minimal' | 'low' | 'default' | 'intense';

export interface AccessibilitySettings {
  gore: GoreLevel;
  shake: ShakeLevel;
  colorblind: ColorblindMode;
  subtitleSpeed: SubtitleSpeed;
  subtitleSize: SubtitleSize;
}

const STORAGE_KEY = 'rr_accessibility_v1';

export const COMFORT_PRESETS: Record<ComfortPreset, Pick<AccessibilitySettings, 'gore' | 'shake'>> = {
  minimal: { gore: 'off', shake: 'off' },
  low: { gore: 'low', shake: 'low' },
  default: { gore: 'normal', shake: 'normal' },
  intense: { gore: 'high', shake: 'high' },
};

const GORE_SCALE: Record<GoreLevel, number> = { off: 0, low: 0.4, normal: 1, high: 1.7 };
const SHAKE_SCALE: Record<ShakeLevel, number> = { off: 0, low: 0.4, normal: 1, high: 1.6 };
const SUB_DURATION: Record<SubtitleSpeed, number> = { slow: 1.5, normal: 1, fast: 0.65 };
const SUB_FONT_PX: Record<SubtitleSize, number> = { small: 12, medium: 14, large: 18 };

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

const prefersReducedMotion = (): boolean => {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const defaults = (hasSavedShake: boolean): AccessibilitySettings => ({
  gore: 'normal',
  shake: !hasSavedShake && prefersReducedMotion() ? 'low' : 'normal',
  colorblind: 'off',
  subtitleSpeed: 'normal',
  subtitleSize: 'medium',
});

const load = (): AccessibilitySettings => {
  let raw: Record<string, unknown> = {};
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (s) raw = JSON.parse(s) ?? {};
  } catch {
    raw = {};
  }
  const d = defaults(typeof raw.shake === 'string');
  return {
    gore: oneOf(raw.gore, ['off', 'low', 'normal', 'high'] as const, d.gore),
    shake: oneOf(raw.shake, ['off', 'low', 'normal', 'high'] as const, d.shake),
    colorblind: oneOf(raw.colorblind, ['off', 'deuteranopia', 'protanopia', 'tritanopia'] as const, d.colorblind),
    subtitleSpeed: oneOf(raw.subtitleSpeed, ['slow', 'normal', 'fast'] as const, d.subtitleSpeed),
    subtitleSize: oneOf(raw.subtitleSize, ['small', 'medium', 'large'] as const, d.subtitleSize),
  };
};

let current: AccessibilitySettings = load();
const listeners = new Set<(s: AccessibilitySettings) => void>();

const mirrorToDom = () => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.colorblind = current.colorblind;
  root.dataset.gore = current.gore;
  root.style.setProperty('--shake-scale', String(SHAKE_SCALE[current.shake]));
};
mirrorToDom();

export function getAccessibility(): AccessibilitySettings {
  return current;
}

export function setAccessibility(patch: Partial<AccessibilitySettings>): void {
  const next = { ...current, ...patch };
  if (
    next.gore === current.gore && next.shake === current.shake && next.colorblind === current.colorblind &&
    next.subtitleSpeed === current.subtitleSpeed && next.subtitleSize === current.subtitleSize
  ) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {}
  mirrorToDom();
  listeners.forEach((fn) => fn(current));
}

export function resetAccessibility(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  current = { ...defaults(false), gore: 'normal' };
  mirrorToDom();
  listeners.forEach((fn) => fn(current));
}

export function subscribeAccessibility(fn: (s: AccessibilitySettings) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useAccessibility(): AccessibilitySettings {
  const [s, setS] = useState(current);
  useEffect(() => {
    setS(current);
    return subscribeAccessibility(setS);
  }, []);
  return s;
}

export function applyComfortPreset(p: ComfortPreset): void {
  setAccessibility({ ...COMFORT_PRESETS[p] });
}

export function getActiveComfortPreset(s: AccessibilitySettings = current): ComfortPreset | 'custom' {
  for (const k of Object.keys(COMFORT_PRESETS) as ComfortPreset[]) {
    if (COMFORT_PRESETS[k].gore === s.gore && COMFORT_PRESETS[k].shake === s.shake) return k;
  }
  return 'custom';
}

/** Gore multiplier; 0 when gore is Off or the legacy controller blood toggle is off. */
export function getGoreScale(): number {
  try {
    if (getControllerSettings().bloodEffectsEnabled === false) return 0;
  } catch {}
  return GORE_SCALE[current.gore];
}
export const isGoreEnabled = (): boolean => getGoreScale() > 0;

export function getShakeScale(): number {
  return SHAKE_SCALE[current.shake];
}

/** Multiply subtitle/cue durationMs by this (Slow 1.5 / Normal 1 / Fast 0.65). */
export function getSubtitleDurationScale(): number {
  return SUB_DURATION[current.subtitleSpeed];
}

export function getSubtitleFontSizePx(): number {
  return SUB_FONT_PX[current.subtitleSize];
}

export const LIVE_GLYPH = '●';
export const BLANK_GLYPH = '○';

export interface LiveBlankPalette {
  live: string;
  blank: string;
  liveBg: string;
  blankBg: string;
}

const PALETTES: Record<ColorblindMode, LiveBlankPalette> = {
  off: { live: '#ef4444', blank: '#e5e5e5', liveBg: 'rgba(239,68,68,0.15)', blankBg: 'rgba(229,229,229,0.08)' },
  // Okabe-Ito vermilion/orange vs blue: distinguishable under red-green deficiency
  deuteranopia: { live: '#e69f00', blank: '#56b4e9', liveBg: 'rgba(230,159,0,0.18)', blankBg: 'rgba(86,180,233,0.14)' },
  protanopia: { live: '#f0e442', blank: '#4a90e2', liveBg: 'rgba(240,228,66,0.16)', blankBg: 'rgba(74,144,226,0.16)' },
  // Blue-yellow deficiency: keep red vs cyan/teal
  tritanopia: { live: '#ff4d6d', blank: '#2ec4b6', liveBg: 'rgba(255,77,109,0.16)', blankBg: 'rgba(46,196,182,0.14)' },
};

export function getLiveBlankPalette(mode: ColorblindMode = current.colorblind): LiveBlankPalette {
  return PALETTES[mode];
}

export function useLiveBlankPalette(): LiveBlankPalette {
  return getLiveBlankPalette(useAccessibility().colorblind);
}
