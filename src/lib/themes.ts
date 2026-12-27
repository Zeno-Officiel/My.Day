import type { AccentId, SoundPackId, ThemeId } from '../types/gamification';
import { getAccentHex, getThemeMeta } from './gamification';
import { getSoundPreferences, unlockAudio } from './sound';

export function applyThemeAndAccent(themeId: ThemeId, accentId: AccentId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const accent = getAccentHex(accentId);
  const theme = getThemeMeta(themeId);
  root.style.setProperty('--md-accent', accent.main);
  root.style.setProperty('--md-accent-hover', accent.hover);
  root.style.setProperty('--md-accent-soft', accent.soft);
  root.style.setProperty('--md-bg', theme.bg);
  root.style.setProperty('--md-overlay', theme.overlay);
  root.style.setProperty('--md-surface', theme.surface);
  root.setAttribute('data-theme', themeId);
  root.setAttribute('data-accent', accentId);
}

/**
 * Play a synthesized sound effect matching the equipped/previewed SoundPackId.
 * Zero external audio dependencies; respects user's global sound enabled/volume settings.
 */
export function playSoundPack(pack: SoundPackId, forcePreview = false): void {
  if (typeof window === 'undefined') return;
  const prefs = getSoundPreferences();
  if (!forcePreview && (!prefs.enabled || prefs.volume <= 0.001)) return;
  const vol = forcePreview ? Math.max(0.45, prefs.volume) : prefs.volume;

  try {
    unlockAudio();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      offset: number,
      duration: number,
      peak: number,
      type: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(Math.max(0.0005, peak * vol), now + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.04);
    };

    switch (pack) {
      case 'soft_bell':
        tone(523.25, 0, 0.9, 0.2, 'sine');
        tone(1046.5, 0.02, 0.55, 0.08, 'sine');
        break;
      case 'digital_chime':
        tone(880, 0, 0.12, 0.18, 'triangle');
        tone(1174.66, 0.12, 0.22, 0.2, 'triangle');
        break;
      case 'minimal_click':
        tone(740, 0, 0.06, 0.16, 'sine');
        break;
      case 'deep_focus':
        tone(220, 0, 1.1, 0.2, 'sine');
        tone(329.63, 0.05, 0.95, 0.12, 'triangle');
        break;
      case 'break_complete':
        tone(440, 0, 0.14, 0.18, 'triangle');
        tone(554.37, 0.12, 0.14, 0.18, 'triangle');
        tone(659.25, 0.24, 0.38, 0.2, 'sine');
        break;
      case 'study_complete':
        tone(392.0, 0, 0.25, 0.18, 'sine');
        tone(493.88, 0.14, 0.25, 0.18, 'sine');
        tone(587.33, 0.28, 0.45, 0.2, 'sine');
        break;
      case 'level_up':
        tone(440, 0, 0.14, 0.2, 'triangle');
        tone(554.37, 0.09, 0.14, 0.2, 'triangle');
        tone(659.25, 0.18, 0.16, 0.22, 'triangle');
        tone(880, 0.28, 0.6, 0.24, 'sine');
        break;
      case 'victory_fanfare':
        tone(523.25, 0, 0.22, 0.18, 'triangle');
        tone(659.25, 0.11, 0.22, 0.18, 'triangle');
        tone(783.99, 0.22, 0.25, 0.2, 'triangle');
        tone(1046.5, 0.34, 0.6, 0.22, 'sine');
        break;
      case 'zen_bowl':
        tone(396, 0, 1.5, 0.18, 'sine');
        tone(792, 0.02, 0.85, 0.06, 'sine');
        break;
      default:
        tone(587.33, 0, 0.25, 0.18, 'sine');
        tone(880, 0.12, 0.35, 0.2, 'sine');
        break;
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1800);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Distinct chime played when a Study countdown reaches 00:00 ("Time to rest!").
 * Uses the user's equipped Store sound pack with a warm completion cadence.
 */
export function playStudyCompleteSound(pack: SoundPackId, forcePreview = false): void {
  if (typeof window === 'undefined') return;
  const prefs = getSoundPreferences();
  if (!forcePreview && (!prefs.enabled || prefs.volume <= 0.001)) return;
  const vol = forcePreview ? Math.max(0.5, prefs.volume) : prefs.volume;

  try {
    unlockAudio();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      offset: number,
      duration: number,
      peak: number,
      type: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(Math.max(0.0005, peak * vol), now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.05);
    };

    switch (pack) {
      case 'soft_bell':
        tone(523.25, 0, 1.0, 0.22, 'sine');
        tone(659.25, 0.22, 1.0, 0.2, 'sine');
        tone(783.99, 0.44, 1.2, 0.22, 'sine');
        break;
      case 'digital_chime':
        tone(784, 0, 0.14, 0.2, 'triangle');
        tone(987.77, 0.15, 0.14, 0.2, 'triangle');
        tone(1174.66, 0.3, 0.42, 0.22, 'triangle');
        break;
      case 'minimal_click':
        tone(659.25, 0, 0.12, 0.2, 'sine');
        tone(987.77, 0.18, 0.18, 0.2, 'sine');
        break;
      case 'deep_focus':
        tone(220, 0, 1.1, 0.22, 'sine');
        tone(277.18, 0.18, 1.1, 0.18, 'triangle');
        tone(329.63, 0.36, 1.3, 0.2, 'sine');
        break;
      case 'break_complete':
        tone(440, 0, 0.22, 0.2, 'triangle');
        tone(554.37, 0.16, 0.22, 0.2, 'triangle');
        tone(659.25, 0.32, 0.55, 0.22, 'sine');
        break;
      case 'study_complete':
        tone(392.0, 0, 0.3, 0.2, 'sine');
        tone(493.88, 0.16, 0.3, 0.2, 'sine');
        tone(587.33, 0.32, 0.6, 0.22, 'sine');
        break;
      case 'level_up':
        tone(440, 0, 0.16, 0.22, 'triangle');
        tone(554.37, 0.11, 0.16, 0.22, 'triangle');
        tone(659.25, 0.22, 0.2, 0.22, 'triangle');
        tone(880, 0.34, 0.68, 0.24, 'sine');
        break;
      case 'victory_fanfare':
        tone(523.25, 0, 0.22, 0.2, 'triangle');
        tone(659.25, 0.14, 0.22, 0.2, 'triangle');
        tone(783.99, 0.28, 0.28, 0.22, 'triangle');
        tone(1046.5, 0.44, 0.75, 0.24, 'sine');
        break;
      case 'zen_bowl':
        tone(396, 0, 1.8, 0.2, 'sine');
        tone(594, 0.05, 1.4, 0.1, 'sine');
        tone(792, 0.1, 1.0, 0.06, 'sine');
        break;
      default:
        // Warm completion bell cadence
        tone(587.33, 0, 0.45, 0.2, 'sine');
        tone(739.99, 0.18, 0.45, 0.2, 'sine');
        tone(880, 0.36, 0.75, 0.22, 'sine');
        break;
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 2200);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Distinct, brisk cue played when a Break countdown reaches 00:00 ("Back to work!").
 * Audibly different in rhythm and interval from playStudyCompleteSound.
 */
export function playBreakCompleteSound(pack: SoundPackId, forcePreview = false): void {
  if (typeof window === 'undefined') return;
  const prefs = getSoundPreferences();
  if (!forcePreview && (!prefs.enabled || prefs.volume <= 0.001)) return;
  const vol = forcePreview ? Math.max(0.5, prefs.volume) : prefs.volume;

  try {
    unlockAudio();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      offset: number,
      duration: number,
      peak: number,
      type: OscillatorType = 'triangle'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(Math.max(0.0005, peak * vol), now + offset + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.04);
    };

    switch (pack) {
      case 'break_complete':
        tone(587.33, 0, 0.12, 0.22, 'triangle');
        tone(783.99, 0.13, 0.12, 0.22, 'triangle');
        tone(1046.5, 0.26, 0.42, 0.24, 'sine');
        break;
      case 'study_complete':
        tone(523.25, 0, 0.14, 0.2, 'triangle');
        tone(659.25, 0.15, 0.38, 0.22, 'sine');
        break;
      case 'level_up':
        tone(523.25, 0, 0.1, 0.2, 'triangle');
        tone(659.25, 0.1, 0.1, 0.2, 'triangle');
        tone(1046.5, 0.21, 0.4, 0.24, 'sine');
        break;
      case 'zen_bowl':
        tone(528, 0, 0.35, 0.18, 'sine');
        tone(528, 0.42, 0.85, 0.22, 'sine');
        break;
      case 'deep_focus':
        tone(329.63, 0, 0.18, 0.2, 'triangle');
        tone(329.63, 0.22, 0.18, 0.2, 'triangle');
        tone(440, 0.44, 0.45, 0.24, 'sine');
        break;
      case 'minimal_click':
        tone(880, 0, 0.07, 0.2, 'triangle');
        tone(880, 0.12, 0.07, 0.2, 'triangle');
        tone(1174.66, 0.24, 0.14, 0.22, 'triangle');
        break;
      default:
        // Alert triple-pulse cue signaling return to focus
        tone(659.25, 0, 0.13, 0.2, 'triangle');
        tone(659.25, 0.16, 0.13, 0.2, 'triangle');
        tone(987.77, 0.33, 0.45, 0.24, 'sine');
        break;
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1800);
  } catch {
    // Ignore audio errors
  }
}
