export type Participant = 'player' | 'dealer';

export type Difficulty = 'NORMAL' | 'HARD' | 'VERY_HARD' | 'NIGHTMARE';

export type GameBranch = 'CLASSIC' | 'REVAMPED';

export type GameState =
  | 'MENU'
  | 'EXPLORING'
  | 'LOADING'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'SHOOTING'
  | 'ITEM_USE'
  | 'ROUND_OVER'
  | 'ESCAPING'
  | 'GAME_OVER'
  | 'VICTORY';

export type ItemType = 'MIRROR' | 'PLIERS' | 'WHISKEY' | 'TOURNIQUET' | 'PENTAGRAM' | 'CIGARETTE' | 'SCALPEL' | 'DEFIBRILLATOR' | 'SYRINGE' | 'RAZORBLADE' | 'MEDKIT';

export interface Chamber {
  isLive: boolean;
  isSpent: boolean;
  isEjected?: boolean;
}

export interface PlayerState {
  health: number; // 0 to 100
  maxHealth: number;
  items: ItemType[];
}

export interface GameContextType {
  gameState: GameState;
  chambers: Chamber[];
  currentChamberIndex: number;
  player: PlayerState;
  dealer: PlayerState;
  liveRoundsInCylinder: number;
  blankRoundsInCylinder: number;
  message: string;
  subMessage: string;
  turnCount: number;
  bloodLevel: number; // Global screen blood effect
}
