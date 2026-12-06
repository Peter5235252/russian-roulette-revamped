import { fingerprint as expectedFingerprint } from 'virtual:game-core-fingerprint';
// @ts-ignore generated file; `?url` makes Vite emit a content-hashed .wasm asset
import wasmUrl from './pkg/russian_roulette_wasm_bg.wasm?url';
import type { Chamber, Difficulty, GameBranch, ItemType, PlayerState } from '../types';
import type { TacticalDecision, TacticalInput } from '../ai/tacticalEngine';

/** Keep this in lockstep with `crates/game-wasm/src/lib.rs`. */
export const GAME_CORE_API_VERSION = 2;

/** Hash of the Rust sources this page was built against (also stamps match saves). */
export const GAME_CORE_FINGERPRINT: string = expectedFingerprint;

export type Participant = 'player' | 'dealer';

export interface RoundResult {
  chambers: Chamber[];
  liveCount: number;
  nextSeed: number;
}

export interface ShotRequest {
  branch: GameBranch;
  difficulty: Difficulty;
  chambers: Chamber[];
  currentChamberIndex: number;
  player: PlayerState;
  dealer: PlayerState;
  shooter: Participant;
  target: Participant;
  doubleDamageActive: Participant | null;
  playerDamageReductionActive: boolean;
  dealerDamageReductionActive: boolean;
  /** Pending tourniquet: the next live hit on this participant is halved. */
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  bloodCurrency: number;
}

export interface ShotResult {
  chambers: Chamber[];
  player: PlayerState;
  dealer: PlayerState;
  chamberWasLive: boolean;
  effectiveTarget: Participant;
  damage: number;
  doubleDamageActive: Participant | null;
  bloodCurrency: number;
  retaliationActive: boolean;
  retainsTurn: boolean;
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  /** Every chamber is spent; the caller must reload the cylinder. */
  cylinderEmpty: boolean;
}

export interface ItemRequest {
  branch: GameBranch;
  chambers: Chamber[];
  currentChamberIndex: number;
  player: PlayerState;
  dealer: PlayerState;
  user: Participant;
  itemIndex: number;
  doubleDamageActive: Participant | null;
  playerDamageReductionEnd: number | null;
  dealerDamageReductionEnd: number | null;
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  nowMs: number;
}

export interface ItemResult {
  chambers: Chamber[];
  currentChamberIndex: number;
  player: PlayerState;
  dealer: PlayerState;
  doubleDamageActive: Participant | null;
  playerDamageReductionEnd: number | null;
  dealerDamageReductionEnd: number | null;
  dealerKnownShell: boolean | null;
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  cylinderEmpty: boolean;
  item: ItemType;
}

export interface RoundRequest {
  difficulty: Difficulty;
  branch: GameBranch;
  seed: number;
}

export interface DropRequest {
  difficulty: Difficulty;
  branch: GameBranch;
  recipient: Participant;
  count: number;
  seed: number;
}

export interface DropResult {
  items: ItemType[];
  nextSeed: number;
}

export interface FloatResult {
  values: number[];
  nextSeed: number;
}

export type ClassicDealerDecision =
  | Omit<Extract<TacticalDecision, { action: 'USE_ITEM' }>, 'reasoning'>
  | Omit<Extract<TacticalDecision, { action: 'SHOOT' }>, 'reasoning'>;

type ClassicDealerRequest = Pick<
  TacticalInput,
  | 'difficulty'
  | 'dealer'
  | 'player'
  | 'liveCount'
  | 'blankCount'
  | 'knownCurrentShell'
  | 'dealerDamageReductionActive'
  | 'itemsUsedThisTurn'
> & { dealerHalveNextHit: boolean; itemRoll: number; mirrorRoll: number };

interface WasmModule {
  default: (input: { module_or_path: string }) => Promise<unknown>;
  api_version: () => number;
  build_fingerprint: () => string;
  create_round: (input: RoundRequest) => RoundResult;
  resolve_shot: (input: ShotRequest) => ShotResult;
  resolve_item: (input: ItemRequest) => ItemResult;
  roll_item_drops: (input: DropRequest) => DropResult;
  roll_floats: (input: { count: number; seed: number }) => FloatResult;
  decide_classic_dealer: (input: ClassicDealerRequest) => ClassicDealerDecision;
}

let gameCorePromise: Promise<WasmModule> | undefined;
let loadedCore: WasmModule | undefined;

/**
 * Loads the Rust-generated module. Vite bundles the wasm-bindgen glue (a
 * hashed chunk) and emits the `.wasm` as a hashed asset, so JS and WASM are
 * always deployed and cached as a matching pair. There is no JavaScript rules
 * fallback: a failed, mismatched or stale game core leaves the game
 * unavailable instead of silently running divergent logic.
 */
export function loadGameCore(): Promise<WasmModule> {
  if (!gameCorePromise) {
    gameCorePromise = (async () => {
      // The generated glue is gitignored (`npm run build:wasm`), so tsc may not
      // see it; the runtime shape is described by WasmModule.
      // @ts-ignore generated file
      const module = (await import('./pkg/russian_roulette_wasm.js')) as unknown as WasmModule;
      await module.default({ module_or_path: wasmUrl });
      if (module.api_version() !== GAME_CORE_API_VERSION) {
        throw new Error(
          `Unsupported game-core API: expected ${GAME_CORE_API_VERSION}, received ${module.api_version()}.`,
        );
      }
      if (module.build_fingerprint() !== expectedFingerprint) {
        throw new Error(
          `Rules engine out of date: the WASM was built from different Rust sources ` +
            `(${module.build_fingerprint()}) than this page expects (${expectedFingerprint}). ` +
            'Rebuild it with `npm run build:wasm` (in dev the watcher does this automatically).',
        );
      }
      loadedCore = module;
      return module;
    })().catch((error) => {
      // Allow a retry (for example a Retry button) after a failed load.
      gameCorePromise = undefined;
      throw error;
    });
  }
  return gameCorePromise;
}

export function isGameCoreReady(): boolean {
  return loadedCore !== undefined;
}

function core(): WasmModule {
  if (!loadedCore) throw new Error('The Rust game core is not loaded yet.');
  return loadedCore;
}

// The functions below are synchronous and require `loadGameCore()` to have
// resolved. The game hook awaits it before a match can start.

export function createCoreRound(difficulty: Difficulty, branch: GameBranch, seed: number): RoundResult {
  return core().create_round({ difficulty, branch, seed: seed >>> 0 });
}

export function resolveCoreShot(request: ShotRequest): ShotResult {
  return core().resolve_shot(request);
}

export function resolveCoreItem(request: ItemRequest): ItemResult {
  return core().resolve_item(request);
}

export function rollCoreItemDrops(request: DropRequest): DropResult {
  return core().roll_item_drops({ ...request, seed: request.seed >>> 0 });
}

export function rollCoreFloats(count: number, seed: number): FloatResult {
  return core().roll_floats({ count, seed: seed >>> 0 });
}

/** Classic dealer policy; `itemRoll` and `mirrorRoll` are unit floats from the seed chain. */
export function decideCoreClassicDealer(
  input: ClassicDealerRequest,
): ClassicDealerDecision {
  return core().decide_classic_dealer(input);
}
