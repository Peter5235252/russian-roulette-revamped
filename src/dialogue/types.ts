/**
 * Shared types for the dialogue system. Pure types only (no runtime imports) so the
 * engine can run under plain node for tests.
 */
export type Side = 'player' | 'dealer';
export type BranchName = 'CLASSIC' | 'REVAMPED';
export type DifficultyName = 'NORMAL' | 'HARD' | 'VERY_HARD' | 'NIGHTMARE';
export type ItemName =
  | 'MIRROR' | 'PLIERS' | 'WHISKEY' | 'TOURNIQUET' | 'PENTAGRAM' | 'CIGARETTE'
  | 'SCALPEL' | 'DEFIBRILLATOR' | 'SYRINGE' | 'RAZORBLADE' | 'MEDKIT';

/** Dealer mood: drifts across the match and biases which lines are picked. */
export type Mood = 'confident' | 'rattled' | 'cruel' | 'cold';

/** Delivery tone. Dealer: mocking/rattled/cold/desperate/impressed. Player: fear/relief/bravado. */
export type Tone =
  | 'mocking' | 'rattled' | 'cold' | 'desperate' | 'impressed'
  | 'fear' | 'relief' | 'bravado' | 'neutral';

/** What the UI renders. durationMs is already scaled by the subtitle-speed setting. */
export interface SubtitleCue {
  speaker: string;
  text: string;
  durationMs?: number;
}

export type DialogueEventType =
  | 'ROUND_LOADED'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'DEALER_THINKING'
  | 'AIM'
  | 'BLANK_ON_SELF'
  | 'BLANK_ON_OTHER'
  | 'LIVE_HIT_SELF'
  | 'LIVE_HIT_OTHER'
  | 'TOURNIQUET_ABSORBED'
  | 'LOW_HP'
  | 'ITEM_USED'
  | 'ITEM_RESULT'
  | 'CONTINUE_TURN'
  | 'ITEM_FINISH'
  | 'IDLE'
  | 'CYLINDER_EMPTY'
  | 'DYING'
  | 'VICTORY'
  | 'SHOP'
  | 'EXPLORE_SPAWN'
  | 'EXPLORE_CORRIDOR'
  | 'EXPLORE_DOOR'
  | 'EXPLORE_SEATED'
  | 'NPC_CHATTER';

export const ALL_EVENT_TYPES: DialogueEventType[] = [
  'ROUND_LOADED', 'PLAYER_TURN', 'DEALER_TURN', 'DEALER_THINKING', 'AIM',
  'BLANK_ON_SELF', 'BLANK_ON_OTHER', 'LIVE_HIT_SELF', 'LIVE_HIT_OTHER',
  'TOURNIQUET_ABSORBED', 'LOW_HP', 'ITEM_USED', 'ITEM_RESULT', 'CONTINUE_TURN',
  'ITEM_FINISH', 'IDLE', 'CYLINDER_EMPTY', 'DYING', 'VICTORY', 'SHOP',
  'EXPLORE_SPAWN', 'EXPLORE_CORRIDOR', 'EXPLORE_DOOR', 'EXPLORE_SEATED', 'NPC_CHATTER',
];

export interface DialogueEvent {
  type: DialogueEventType;
  /** Who performed it: shooter / item user / who is hurt (LOW_HP, TOURNIQUET_ABSORBED) / who died (DYING). */
  actor?: Side;
  /** Who was aimed at / hit. */
  target?: Side;
  item?: ItemName;
  /** HP actually lost (live hits, tourniquet-halved hits). */
  damage?: number;
  /** Event specific flavour, e.g. mirror results: 'live' | 'blank' | 'flipOther' | 'flipCurrent' | 'allLive'. */
  variant?: string;
  /** NPC role (LOOKOUT, BARTENDER, HUSTLER, ENFORCER, PATRON). */
  role?: string;
  /** Stable per-NPC id so repeat conversations can be recognised. */
  npcId?: string | number;
  /** Shop price. */
  cost?: number;
}

export interface ShotRecord {
  shooter: Side;
  target: Side;
  live: boolean;
  damage: number;
}

export interface ItemRecord {
  user: Side;
  item: ItemName;
}

/** Snapshot of the game at the moment of the event (after any state change the event describes). */
export interface DialogueContext {
  playerHp: number;
  playerMaxHp: number;
  dealerHp: number;
  dealerMaxHp: number;
  liveLeft: number;
  blankLeft: number;
  difficulty?: DifficultyName;
  branch?: BranchName;
  /** Cylinder number this match (1-based). Defaults to the engine's own count. */
  round?: number;
  /** Time the player has stalled on their turn. */
  hesitationMs?: number;
  /** What the Dealer knows about the current shell: true live, false blank, null unknown. */
  dealerKnewShell?: boolean | null;
  /** Shot history this round. Defaults to what the engine observed. */
  shots?: ShotRecord[];
  /** Recently used items, oldest first. Defaults to what the engine observed. */
  recentItems?: ItemRecord[];
}

export type Range = [number, number];

/** All specified keys must match. Ranges are inclusive. */
export interface Cond {
  actor?: Side | Side[];
  target?: Side;
  moods?: Mood[];
  branch?: BranchName;
  difficulty?: DifficultyName[];
  items?: ItemName[];
  variant?: string[];
  /** Player / Dealer HP as a fraction of max (0..1). */
  pHp?: Range;
  dHp?: Range;
  live?: Range;
  blank?: Range;
  /** live / (live + blank), 0..1. */
  odds?: Range;
  blankStreak?: Range;
  hitStreak?: Range;
  shots?: Range;
  /** nth use of this item by the actor this match. */
  nth?: Range;
  round?: Range;
  hesitation?: Range;
  knew?: 'live' | 'blank' | 'none' | 'any';
  role?: string[];
  /** nth conversation with this particular NPC. */
  talks?: Range;
  /** Conversations with any NPC so far. */
  totalTalks?: Range;
  damage?: Range;
}

export interface FollowUp {
  speaker: string;
  text: string;
  tone?: Tone;
}

export interface LineDef {
  id: string;
  /** 'dealer' | 'player' | 'npc' (label from event.role) | a literal label. */
  speaker: string;
  text: string;
  tone: Tone;
  weight: number;
  cond?: Cond;
  /** Further cues delivered after this one (a reply, or the rest of a sequence). */
  then?: FollowUp[];
  /** Template slots referenced in text + follow-ups. */
  slots: string[];
}

export type LineTable = Partial<Record<DialogueEventType, LineDef[]>>;

export interface DialogueResult {
  cues: SubtitleCue[];
  tone: Tone;
  mood: Mood;
  lineIds: string[];
  eventType: DialogueEventType;
}

export interface SayOptions {
  /** Always speak (informational lines). Skips the chance roll and deliberate silence. */
  force?: boolean;
  /** Override the base chance of speaking (0..1). */
  chance?: number;
  /** Caller-side cooldown: observe the event but stay silent. */
  blocked?: boolean;
  /** The caller already called observe() for this event (or for a related shot event). */
  skipObserve?: boolean;
}
