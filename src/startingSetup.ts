/**
 * Starting health, starting items and per-cylinder item refills for every difficulty and mode.
 * One table shared by the game hook and the balance simulation (`npm run sim:balance`), so the numbers
 * the simulation tunes are the numbers the game plays. Pure data, no imports (runs under node).
 */
export type SetupDifficulty = 'NORMAL' | 'HARD' | 'VERY_HARD' | 'NIGHTMARE';
export type SetupBranch = 'CLASSIC' | 'REVAMPED';

export interface StartingSetup {
  playerHealth: number;
  playerItems: number;
  dealerHealth: number;
  dealerItems: number;
  /** Items each side receives whenever the cylinder is reloaded. */
  playerRefill: number;
  dealerRefill: number;
}

const TABLE: Record<SetupBranch, Record<SetupDifficulty, StartingSetup>> = {
  REVAMPED: {
    NORMAL: { playerHealth: 85, playerItems: 3, dealerHealth: 120, dealerItems: 3, playerRefill: 2, dealerRefill: 1 },
    HARD: { playerHealth: 85, playerItems: 2, dealerHealth: 100, dealerItems: 4, playerRefill: 2, dealerRefill: 2 },
    VERY_HARD: { playerHealth: 75, playerItems: 1, dealerHealth: 90, dealerItems: 3, playerRefill: 2, dealerRefill: 1 },
    NIGHTMARE: { playerHealth: 70, playerItems: 1, dealerHealth: 90, dealerItems: 3, playerRefill: 2, dealerRefill: 1 },
  },
  CLASSIC: {
    NORMAL: { playerHealth: 100, playerItems: 3, dealerHealth: 150, dealerItems: 2, playerRefill: 1, dealerRefill: 2 },
    HARD: { playerHealth: 90, playerItems: 2, dealerHealth: 160, dealerItems: 3, playerRefill: 2, dealerRefill: 1 },
    VERY_HARD: { playerHealth: 75, playerItems: 1, dealerHealth: 160, dealerItems: 3, playerRefill: 2, dealerRefill: 1 },
    NIGHTMARE: { playerHealth: 65, playerItems: 1, dealerHealth: 170, dealerItems: 4, playerRefill: 2, dealerRefill: 1 },
  },
};

export function getStartingSetup(difficulty: SetupDifficulty, branch: SetupBranch): StartingSetup {
  return TABLE[branch][difficulty];
}
