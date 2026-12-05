/**
 * Dialogue system entry point. See ./README.md.
 */
import { getSubtitleDurationScale } from '../settings/accessibility';
import { createDialogueEngine, deriveDialogueSeed } from './engine.ts';
import type { DialogueEngine } from './engine.ts';
import { LINES } from './lines.ts';

export type {
  Cond, DialogueContext, DialogueEvent, DialogueEventType, DialogueResult, ItemRecord, LineDef,
  Mood, SayOptions, ShotRecord, Side, SubtitleCue, Tone,
} from './types.ts';
export { ALL_EVENT_TYPES } from './types.ts';
export { createDialogueEngine, createSeededRng, deriveDialogueSeed, estimateDurationMs } from './engine.ts';
export type { DialogueEngine } from './engine.ts';
export { LINES, countLines } from './lines.ts';

/**
 * The game's engine: built-in lines, durations scaled by the accessibility subtitle-speed
 * setting, PRNG seeded from the match's initialSeed (separate from the rules seed chain).
 */
export function createGameDialogue(initialSeed = 1): DialogueEngine {
  return createDialogueEngine({
    seed: deriveDialogueSeed(initialSeed),
    lines: LINES,
    durationScale: getSubtitleDurationScale,
  });
}

/** Re-seed an engine for a new match from the game's initialSeed. */
export function reseedGameDialogue(engine: DialogueEngine, initialSeed: number): void {
  engine.reset(deriveDialogueSeed(initialSeed));
}
