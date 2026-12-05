/**
 * First-match tutorial: short contextual coach marks, triggered by game state at the table.
 * Completion is stored in localStorage (`rr_tutorial_v1`). Pure TypeScript (see scripts/test-progress.mjs).
 *
 * Marks never block input: they are display-only cards that fade on their own, when the player does what they
 * describe, or when the tutorial is skipped (card button, or Settings > Comfort & Access).
 */
import { defaultStore, isRecord, readJson, writeJson } from './storage.ts';
import type { KeyValueStore } from './storage.ts';

export const TUTORIAL_KEY = 'rr_tutorial_v1';

export type TutorialStepId = 'cylinder' | 'shooting' | 'items' | 'blood';

/** Order in which marks are offered. */
export const TUTORIAL_ORDER: readonly TutorialStepId[] = ['cylinder', 'shooting', 'items', 'blood'];

export interface TutorialState {
  schema: 1;
  /** All marks were shown. */
  completed: boolean;
  /** The player skipped the tutorial. */
  skipped: boolean;
  seen: TutorialStepId[];
}

export const freshTutorial = (): TutorialState => ({ schema: 1, completed: false, skipped: false, seen: [] });

export function loadTutorial(store: KeyValueStore | null = defaultStore()): TutorialState {
  const raw = readJson(TUTORIAL_KEY, store);
  if (!isRecord(raw) || raw.schema !== 1 || !Array.isArray(raw.seen)) return freshTutorial();
  const seen = raw.seen.filter((id): id is TutorialStepId => (TUTORIAL_ORDER as readonly unknown[]).includes(id));
  return { schema: 1, completed: raw.completed === true, skipped: raw.skipped === true, seen: [...new Set(seen)] };
}

export const saveTutorial = (state: TutorialState, store: KeyValueStore | null = defaultStore()): boolean =>
  writeJson(TUTORIAL_KEY, state, store);

/** Marks are shown until the tutorial was completed or skipped. */
export const isTutorialActive = (state: TutorialState): boolean => !state.completed && !state.skipped;

export function markSeen(state: TutorialState, id: TutorialStepId): TutorialState {
  if (state.seen.includes(id)) return state;
  const seen = [...state.seen, id];
  return { ...state, seen, completed: TUTORIAL_ORDER.every((step) => seen.includes(step)) };
}

export const skipTutorial = (state: TutorialState): TutorialState => ({ ...state, skipped: true });

/** Replay from the menu: forget progress and show every mark again. */
export const resetTutorial = (): TutorialState => freshTutorial();

/** What the game looks like right now. */
export interface TutorialContext {
  gameState: string;
  branch: 'CLASSIC' | 'REVAMPED';
  difficulty: 'NORMAL' | 'HARD' | 'VERY_HARD' | 'NIGHTMARE';
  playerItems: string[];
  bloodCurrency: number;
  /** Cheapest shop item at this difficulty. */
  cheapestPrice: number;
  paused: boolean;
}

/**
 * The next mark to show, or null. Triggers: the first time the player can act, the first turn after that,
 * a turn with items in the rack, and the first time they can afford something.
 */
export function nextTutorialStep(state: TutorialState, ctx: TutorialContext): TutorialStepId | null {
  if (!isTutorialActive(state) || ctx.paused || ctx.gameState !== 'PLAYER_TURN') return null;
  for (const id of TUTORIAL_ORDER) {
    if (state.seen.includes(id)) continue;
    switch (id) {
      case 'cylinder':
        return id;
      case 'shooting':
        if (state.seen.includes('cylinder')) return id;
        return null;
      case 'items':
        if (state.seen.includes('shooting') && ctx.playerItems.length > 0) return id;
        continue;
      case 'blood':
        if (state.seen.includes('shooting') && ctx.bloodCurrency >= ctx.cheapestPrice) return id;
        continue;
    }
  }
  return null;
}

export interface TutorialCopy {
  title: string;
  /** Each entry is one short line; `{live}` and `{blank}` are replaced by the colour-safe glyphs in the UI. */
  lines: string[];
}

const ITEM_LINES_REVAMPED = [
  'MIRROR: peek at the shell in the chamber.',
  'TOURNIQUET: the next live round that hits you does half damage.',
  'SCALPEL: your next shot does double damage.',
];
const ITEM_LINES_CLASSIC = [
  'MIRROR (Classic): curses the next blank into a live round.',
  'TOURNIQUET: the next live round that hits you does half damage.',
  'No SCALPEL in Classic.',
];

/** Copy for a mark. Depends on the mode so Classic players are told the Classic rules. */
export function tutorialCopy(id: TutorialStepId, ctx: Pick<TutorialContext, 'branch' | 'difficulty'>): TutorialCopy {
  const classic = ctx.branch === 'CLASSIC';
  switch (id) {
    case 'cylinder': {
      const hud: Record<TutorialContext['difficulty'], string> = {
        NORMAL: 'The panel bottom-left counts the live {live} and blank {blank} shells left.',
        HARD: 'On Hard the panel only shows how many shells are left, not which kind.',
        VERY_HARD: 'On Very Hard there is no panel: count the shots yourself.',
        NIGHTMARE: 'On Nightmare the panel lies. Trust what you have seen fired.',
      };
      return {
        title: 'THE CYLINDER',
        lines: ['Six chambers, some live {live}, the rest blank {blank}. The cylinder reloads when it is empty.', hud[ctx.difficulty]],
      };
    }
    case 'shooting':
      return classic
        ? {
            title: 'CLASSIC RULES',
            lines: [
              'In Classic you can only shoot yourself, and the turn always passes after a shot.',
              'A live round hurts you less than in Revamped. There is no Scalpel.',
            ],
          }
        : {
            title: 'SHOOT SELF OR DEALER',
            lines: [
              'A blank on yourself keeps your turn. A live round on yourself does DOUBLE damage.',
              'Shooting the Dealer passes the turn if it is a blank. A live round hurts him.',
              'Classic mode (unlocked later) lets you only shoot yourself, for less damage.',
            ],
          };
    case 'items':
      return { title: 'ITEMS', lines: [...(classic ? ITEM_LINES_CLASSIC : ITEM_LINES_REVAMPED), 'Use an item from the rack before you pull the trigger.'] };
    case 'blood':
      return {
        title: 'BLOOD IS CURRENCY',
        lines: [
          'Blank shots on yourself and live hits on the Dealer earn blood.',
          'Look at the shop shelf and spend it on items. Prices rise with difficulty.',
        ],
      };
  }
}
