import { useState, useRef, useEffect, useCallback } from 'react';
import { GameState, GameBranch, Chamber, PlayerState, ItemType, Difficulty } from '../types';
import { isRevampedCompleted, markRevampedCompleted } from '../gameData';
import { createGameDialogue, reseedGameDialogue } from '../dialogue';
import type { DialogueContext, DialogueEvent, DialogueEngine, SubtitleCue } from '../dialogue';
import { getSubtitleDurationScale } from '../settings/accessibility';
import { playStartAudio, startAmbientDrone, stopAmbientDrone, playGunshot, playEmptyClick, playItemSound, playBloodSplatter } from '../audio';
import { vibrateGamepad } from '../controller';
import { decideDealerMove } from '../ai/tacticalEngine';
import { getStartingSetup } from '../startingSetup';
import { dropSeed, roundSeed } from '../progress/seeds';
import { clearSave, loadSave, writeSave } from '../progress/save';
import type { SavedMatch } from '../progress/save';
import { createTally, finishRun, recordAndSave, tallyItem, tallyShot } from '../progress/stats';
import type { RunTally } from '../progress/stats';
import { markDailyFinished } from '../progress/daily';
import {
  GAME_CORE_API_VERSION,
  GAME_CORE_FINGERPRINT,
  createCoreRound,
  decideCoreClassicDealer,
  loadGameCore,
  resolveCoreItem,
  resolveCoreShot,
  rollCoreFloats,
  rollCoreItemDrops,
} from '../wasm/gameCore';

const INITIAL_HEALTH = 100;

const randomSeed = (): number => {
  try {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] || 1;
  } catch {
    return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  }
};

export type CoreStatus = 'loading' | 'ready' | 'error';

interface CoreState {
  gameState: GameState;
  difficulty: Difficulty;
  branch: GameBranch;
  chambers: Chamber[];
  currentChamberIndex: number;
  player: PlayerState;
  dealer: PlayerState;
  dialogueSpeaker: string;
  message: string;
  subMessage: string;
  bloodLevel: number;
  turnSequence: number;
  retaliationActive: boolean;
  playerDamageReductionEnd: number | null;
  dealerDamageReductionEnd: number | null;
  bloodCurrency: number;
  doubleDamageActive: 'player' | 'dealer' | null;
  roundsSurvived: number;
  shooter: 'player' | 'dealer' | null;
  target: 'player' | 'dealer' | null;
  activeItemType: ItemType | null;
  activeItemUser: 'player' | 'dealer' | null;
  /** Pending tourniquet: the next live hit on this participant is halved. */
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  /** Seed the match started from (reproduce a run by passing it back to startGame). */
  initialSeed: number;
  /** Position of the Dealer AI's seed chain; advances with every Rust RNG call the AI makes. */
  rngSeed: number;
  /** Cylinders loaded this match (1-based while playing). Cylinder N and its drops derive from initialSeed + N. */
  matchRound: number;
}

/** Daily Chamber attempt data for the running match (null = ordinary match). */
export interface DailyMatchInfo {
  key: string;
  /** First attempt of the UTC day (recorded as the daily); later attempts are practice. */
  official: boolean;
}

export type StartGameOptions = { daily?: DailyMatchInfo | null };

/** Browser time is not meaningful across reloads: the save keeps the remaining cigarette protection instead. */
const remainingMs = (end: number | null): number | null => {
  if (!end) return null;
  const left = end - Date.now();
  return left > 0 ? Math.min(left, 60_000) : null;
};

export const useGameState = (isPaused: boolean = false) => {
  const [state, setState] = useState<CoreState>({
    gameState: 'MENU',
    difficulty: 'NORMAL',
    branch: 'REVAMPED',
    chambers: [],
    currentChamberIndex: 0,
    player: { health: INITIAL_HEALTH, maxHealth: INITIAL_HEALTH, items: [] },
    dealer: { health: INITIAL_HEALTH, maxHealth: INITIAL_HEALTH, items: [] },
    dialogueSpeaker: '',
    message: '',
    subMessage: '',
    bloodLevel: 0,
    turnSequence: 0,
    retaliationActive: false,
    playerDamageReductionEnd: null,
    dealerDamageReductionEnd: null,
    bloodCurrency: 0,
    doubleDamageActive: null,
    roundsSurvived: 0,
    shooter: null,
    target: null,
    activeItemType: null,
    activeItemUser: null,
    playerHalveNextHit: false,
    dealerHalveNextHit: false,
    initialSeed: 0,
    rngSeed: 0,
    matchRound: 0,
  });

  const [coreStatus, setCoreStatus] = useState<CoreStatus>('loading');
  const [coreError, setCoreError] = useState<string | null>(null);
  const cylinderEmptyRef = useRef(false);

  const stateRef = useRef<CoreState>(state);
  stateRef.current = state;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const pauseStartedAtRef = useRef<number | null>(null);
  const speechRemainingMsRef = useRef(0);
  const speechDeadlineRef = useRef(0);
  const speechTextRef = useRef('');
  const dealerItemsUsedThisTurnRef = useRef(0);
  const dealerKnownShellRef = useRef<boolean | null>(null);
  const lastSpokenAtRef = useRef(0);
  const lastSpokenTextRef = useRef('');
  const speechClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bumped by every new speech so queued follow-up cues of an older exchange are dropped. */
  const speechTokenRef = useRef(0);
  /** When the player's current turn began (for hesitation lines). */
  const playerTurnSinceRef = useRef(0);
  /** Dialogue selector with its own PRNG (separate from the rules seed chain). Shared with Arena3D. */
  const dialogueRef = useRef<DialogueEngine | null>(null);
  if (dialogueRef.current === null) dialogueRef.current = createGameDialogue(1);
  const dialogue = dialogueRef.current;
  /** Per-match counters for the Records screen (null between matches). */
  const tallyRef = useRef<RunTally | null>(null);
  const dailyRef = useRef<DailyMatchInfo | null>(null);
  const coreVersion = { api: GAME_CORE_API_VERSION, fingerprint: GAME_CORE_FINGERPRINT };

  const initCore = useCallback(() => {
    setCoreStatus('loading');
    setCoreError(null);
    return loadGameCore().then(
      () => { setCoreStatus('ready'); return true; },
      (error: unknown) => {
        setCoreError(error instanceof Error ? error.message : String(error));
        setCoreStatus('error');
        return false;
      }
    );
  }, []);

  useEffect(() => { void initCore(); }, [initCore]);

  const reportCoreError = (error: unknown) => {
    console.error('Rust game core failure', error);
    setCoreError(error instanceof Error ? error.message : String(error));
    setCoreStatus('error');
  };

  /** Records the seed returned by a Rust RNG call without triggering a render. */
  const advanceSeed = (nextSeed: number) => {
    stateRef.current = { ...stateRef.current, rngSeed: nextSeed >>> 0 };
  };

  /** Drops are derived from the match seed and the cylinder number, so they never depend on the Dealer AI's draws. */
  const rollDrops = (count: number, difficulty: Difficulty, recipient: 'player' | 'dealer', branch: GameBranch, round: number): ItemType[] => {
    const result = rollCoreItemDrops({ count, difficulty, recipient, branch, seed: dropSeed(stateRef.current.initialSeed, round, recipient) });
    return result.items;
  };

  const rollUnitFloats = (count: number): number[] => {
    const result = rollCoreFloats(count, stateRef.current.rngSeed);
    advanceSeed(result.nextSeed);
    return result.values;
  };

  const updateState = useCallback((patch: Partial<CoreState>) => {
    stateRef.current = { ...stateRef.current, ...patch, turnSequence: stateRef.current.turnSequence + 1 };
    setState(stateRef.current);
  }, []);

  const clearDialogue = useCallback(() => {
    speechTokenRef.current += 1;
    if (speechClearTimerRef.current) {
      clearTimeout(speechClearTimerRef.current);
      speechClearTimerRef.current = null;
    }
    speechRemainingMsRef.current = 0;
    speechDeadlineRef.current = 0;
    speechTextRef.current = '';
    if (stateRef.current.message || stateRef.current.dialogueSpeaker || stateRef.current.subMessage) {
      updateState({ dialogueSpeaker: '', message: '', subMessage: '' });
    }
  }, [updateState]);

  const speakLine = useCallback((
    speaker: string,
    text: string,
    options?: { autoClearMs?: number; patch?: Partial<CoreState>; prescaled?: boolean }
  ) => {
    speechTokenRef.current += 1;
    if (speechClearTimerRef.current) {
      clearTimeout(speechClearTimerRef.current);
      speechClearTimerRef.current = null;
    }
    lastSpokenAtRef.current = Date.now();
    lastSpokenTextRef.current = text;
    updateState({
      ...(options?.patch || {}),
      dialogueSpeaker: speaker,
      message: text,
      subMessage: '',
    });
    // Cue durations from the dialogue system are already scaled by the subtitle-speed setting.
    const baseClearMs = options?.autoClearMs ?? 4200;
    const autoClearMs = options?.prescaled ? baseClearMs : baseClearMs * getSubtitleDurationScale();
    if (autoClearMs > 0) {
      speechTextRef.current = text;
      if (isPausedRef.current) {
        speechRemainingMsRef.current = autoClearMs;
        speechDeadlineRef.current = 0;
      } else {
        speechRemainingMsRef.current = 0;
        speechDeadlineRef.current = Date.now() + autoClearMs;
        speechClearTimerRef.current = setTimeout(() => {
          speechClearTimerRef.current = null;
          speechDeadlineRef.current = 0;
          if (stateRef.current.message === text) {
            updateState({ dialogueSpeaker: '', message: '', subMessage: '' });
          }
        }, autoClearMs);
      }
    } else {
      speechRemainingMsRef.current = 0;
      speechDeadlineRef.current = 0;
      speechTextRef.current = '';
    }
  }, [updateState]);

  /** Snapshot of the game for the dialogue selector. Overrides let callers describe post-action state. */
  const buildDialogueContext = (
    over?: { chambers?: Chamber[]; player?: PlayerState; dealer?: PlayerState; hesitationMs?: number }
  ): DialogueContext => {
    const cur = stateRef.current;
    const chambers = over?.chambers ?? cur.chambers;
    const player = over?.player ?? cur.player;
    const dealerState = over?.dealer ?? cur.dealer;
    return {
      playerHp: player.health,
      playerMaxHp: player.maxHealth,
      dealerHp: dealerState.health,
      dealerMaxHp: dealerState.maxHealth,
      liveLeft: chambers.filter(c => c.isLive && !c.isSpent).length,
      blankLeft: chambers.filter(c => !c.isLive && !c.isSpent).length,
      difficulty: cur.difficulty,
      branch: cur.branch,
      hesitationMs: over?.hesitationMs,
      dealerKnewShell: dealerKnownShellRef.current,
    };
  };

  /** Plays cues in order: the first now, the rest after the previous one has been read. */
  const speakCues = useCallback((
    cues: SubtitleCue[],
    options?: { patch?: Partial<CoreState>; sticky?: boolean }
  ) => {
    if (cues.length === 0) return;
    const first = cues[0];
    speakLine(first.speaker, first.text, {
      autoClearMs: options?.sticky && cues.length === 1 ? 0 : (first.durationMs ?? 3600),
      patch: options?.patch,
      prescaled: true,
    });
    let token = speechTokenRef.current;
    const playRest = async (index: number, previous: SubtitleCue) => {
      if (index >= cues.length) return;
      await wait((previous.durationMs ?? 3600) + 320);
      if (speechTokenRef.current !== token) return;
      const cue = cues[index];
      speakLine(cue.speaker, cue.text, { autoClearMs: cue.durationMs ?? 3600, prescaled: true });
      token = speechTokenRef.current;
      void playRest(index + 1, cue);
    };
    if (cues.length > 1) void playRest(1, first);
  }, [speakLine]);

  /**
   * Describe a game event to the dialogue system and play whatever it decides to say.
   * Silence is a valid answer. The optional patch is always applied, spoken or not.
   */
  const sayEvent = useCallback((
    event: DialogueEvent,
    options?: {
      minCooldownMs?: number; chance?: number; force?: boolean; sticky?: boolean; skipObserve?: boolean;
      clearIfSkipped?: boolean; patch?: Partial<CoreState>; ctx?: DialogueContext;
    }
  ): boolean => {
    const minCooldown = options?.minCooldownMs ?? 3800;
    const elapsed = Date.now() - lastSpokenAtRef.current;
    const result = dialogue.say(event, options?.ctx ?? buildDialogueContext(), {
      force: options?.force,
      chance: options?.chance,
      blocked: elapsed < minCooldown,
      skipObserve: options?.skipObserve,
    });
    if (result) {
      speakCues(result.cues, { patch: options?.patch, sticky: options?.sticky });
      return true;
    }
    if (options?.clearIfSkipped) {
      speechTokenRef.current += 1;
      if (speechClearTimerRef.current) {
        clearTimeout(speechClearTimerRef.current);
        speechClearTimerRef.current = null;
      }
      updateState({
        ...(options?.patch || {}),
        dialogueSpeaker: '',
        message: '',
        subMessage: '',
      });
    } else if (options?.patch) {
      updateState(options.patch);
    }
    return false;
    // buildDialogueContext only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogue, speakCues, updateState]);

  useEffect(() => {
    return () => {
      if (speechClearTimerRef.current) {
        clearTimeout(speechClearTimerRef.current);
      }
      stopAmbientDrone();
    };
  }, []);

  useEffect(() => {
    if (isPaused) {
      if (pauseStartedAtRef.current === null) {
        pauseStartedAtRef.current = Date.now();
      }
      if (speechClearTimerRef.current) {
        clearTimeout(speechClearTimerRef.current);
        speechClearTimerRef.current = null;
        speechRemainingMsRef.current = Math.max(250, speechDeadlineRef.current - Date.now());
      }
    } else if (pauseStartedAtRef.current !== null) {
      const pausedDelta = Math.max(0, Date.now() - pauseStartedAtRef.current);
      pauseStartedAtRef.current = null;
      lastSpokenAtRef.current += pausedDelta;
      if (playerTurnSinceRef.current) playerTurnSinceRef.current += pausedDelta;

      const pEnd = stateRef.current.playerDamageReductionEnd;
      const dEnd = stateRef.current.dealerDamageReductionEnd;
      if (pEnd || dEnd) {
        updateState({
          ...(pEnd ? { playerDamageReductionEnd: pEnd + pausedDelta } : {}),
          ...(dEnd ? { dealerDamageReductionEnd: dEnd + pausedDelta } : {}),
        });
      }

      if (speechRemainingMsRef.current > 0) {
        const rem = speechRemainingMsRef.current;
        const text = speechTextRef.current;
        speechRemainingMsRef.current = 0;
        speechDeadlineRef.current = Date.now() + rem;
        speechClearTimerRef.current = setTimeout(() => {
          speechClearTimerRef.current = null;
          speechDeadlineRef.current = 0;
          if (stateRef.current.message === text) {
            updateState({ dialogueSpeaker: '', message: '', subMessage: '' });
          }
        }, rem);
      }
    }
  }, [isPaused, updateState]);

  const liveCount = state.chambers.filter(c => c.isLive && !c.isSpent).length;
  const blankCount = state.chambers.filter(c => !c.isLive && !c.isSpent).length;

  const wait = useCallback((ms: number) => {
    if (ms <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let elapsed = 0;
      let lastCheck = performance.now();
      const step = () => {
        const now = performance.now();
        if (!isPausedRef.current) {
          elapsed += now - lastCheck;
        }
        lastCheck = now;
        if (elapsed >= ms) {
          resolve();
        } else {
          setTimeout(step, Math.min(25, Math.max(10, ms - elapsed)));
        }
      };
      setTimeout(step, Math.min(25, ms));
    });
  }, []);

  const startRound = async (initialLoading = false) => {
    dealerItemsUsedThisTurnRef.current = 0;
    dealerKnownShellRef.current = null;
    startAmbientDrone();
    updateState({ gameState: 'LOADING' });
    cylinderEmptyRef.current = false;
    let newChambers: Chamber[];
    const roundNumber = stateRef.current.matchRound + 1;
    try {
      const round = createCoreRound(stateRef.current.difficulty, stateRef.current.branch, roundSeed(stateRef.current.initialSeed, roundNumber));
      newChambers = round.chambers;
    } catch (error) {
      reportCoreError(error);
      return;
    }
    
    sayEvent(
      { type: 'ROUND_LOADED' },
      {
        minCooldownMs: 0,
        chance: initialLoading ? 0.75 : undefined,
        ctx: buildDialogueContext({ chambers: newChambers }),
        patch: {
          chambers: newChambers,
          matchRound: roundNumber,
          currentChamberIndex: 0,
          retaliationActive: false,
          doubleDamageActive: null,
          shooter: null,
          target: null,
          activeItemType: null,
          activeItemUser: null,
        },
      }
    );
    
    if (!initialLoading) {
       const diff = stateRef.current.difficulty;
       const branch = stateRef.current.branch;
       const p = stateRef.current.player;
       const d = stateRef.current.dealer;
       const setup = getStartingSetup(diff, branch);
       try {
         const playerDrops = rollDrops(setup.playerRefill, diff, 'player', branch, roundNumber);
         const dealerDrops = rollDrops(setup.dealerRefill, diff, 'dealer', branch, roundNumber);
         updateState({
           player: { ...p, items: [...p.items, ...playerDrops].slice(0, 8) },
           dealer: { ...d, items: [...d.items, ...dealerDrops].slice(0, 8) }
         });
       } catch (error) {
         reportCoreError(error);
         return;
       }
    }

    if (tallyRef.current) tallyRef.current.rounds += 1;

    await wait(2200);
    if (stateRef.current.gameState !== 'LOADING') return;
    playerTurnSinceRef.current = Date.now();
    sayEvent(
      { type: 'PLAYER_TURN', actor: 'player' },
      {
        minCooldownMs: 4200,
        patch: { gameState: 'PLAYER_TURN' },
      }
    );
  };

  const startGame = async (
    difficulty: Difficulty = 'NORMAL',
    nextRound = false,
    branch: GameBranch = stateRef.current.branch || 'REVAMPED',
    skipClubWalk = false,
    seed?: number,
    options?: StartGameOptions
  ) => {
    playStartAudio();

    // The Rust core owns the rules: nothing can start until it has loaded.
    if (!(await initCore())) return;

    const requestedBranch: GameBranch =
      branch === 'CLASSIC' && !isRevampedCompleted() ? 'REVAMPED' : branch;
    const setup = getStartingSetup(difficulty, requestedBranch);
    const pHealth = setup.playerHealth, pItems = setup.playerItems, dHealth = setup.dealerHealth, dItems = setup.dealerItems;

    const isNextRound = nextRound || (stateRef.current.gameState === 'GAME_OVER' && stateRef.current.player.health > 0);
    if (!isNextRound) {
      const startSeed = (seed !== undefined ? seed >>> 0 : randomSeed()) || 1;
      stateRef.current = { ...stateRef.current, initialSeed: startSeed, rngSeed: startSeed, matchRound: 0 };
      // Dialogue gets its own PRNG stream derived from the seed, so it never perturbs the rules chain.
      reseedGameDialogue(dialogue, startSeed);
      dailyRef.current = options?.daily ?? null;
      tallyRef.current = createTally();
      clearSave();
    }
    let currentItems: ItemType[];
    let dealerItems: ItemType[];
    try {
      currentItems = isNextRound
        ? stateRef.current.player.items
        : rollDrops(pItems, difficulty, 'player', requestedBranch, 0);
      dealerItems = rollDrops(dItems, difficulty, 'dealer', requestedBranch, 0);
    } catch (error) {
      reportCoreError(error);
      return;
    }

    updateState({
      difficulty,
      branch: requestedBranch,
      chambers: !isNextRound && !skipClubWalk ? [] : stateRef.current.chambers,
      player: { health: pHealth, maxHealth: pHealth, items: currentItems },
      dealer: { health: dHealth, maxHealth: dHealth, items: dealerItems },
      bloodLevel: 0,
      roundsSurvived: isNextRound ? stateRef.current.roundsSurvived : 0,
      bloodCurrency: isNextRound ? stateRef.current.bloodCurrency : 0,
      matchRound: isNextRound ? stateRef.current.matchRound : 0,
      turnSequence: 0,
      doubleDamageActive: null,
      retaliationActive: false,
      playerDamageReductionEnd: null,
      dealerDamageReductionEnd: null,
      shooter: null,
      target: null,
      activeItemType: null,
      activeItemUser: null,
      playerHalveNextHit: false,
      dealerHalveNextHit: false,
    });

    if (!isNextRound && !skipClubWalk) {
      stopAmbientDrone();
      clearDialogue();
      updateState({
        gameState: 'EXPLORING',
      });
      return;
    }

    await startRound(true);
  };

  const enterTableFromExploration = async () => {
    if (stateRef.current.gameState !== 'EXPLORING') return;
    await startRound(true);
  };

  /** Writes the finished match to the run history (once per match). */
  const recordMatchEnd = (won: boolean) => {
    const tally = tallyRef.current;
    if (!tally) return;
    tallyRef.current = null;
    const s = stateRef.current;
    const daily = dailyRef.current;
    try {
      const run = finishRun(tally, {
        mode: s.branch,
        difficulty: s.difficulty,
        seed: s.initialSeed,
        daily: Boolean(daily?.official),
        dailyKey: daily?.key ?? null,
        won,
      });
      recordAndSave(run);
      if (daily?.official) markDailyFinished(daily.key);
      window.dispatchEvent(new CustomEvent('rr-stats-updated'));
    } catch (error) {
      console.warn('Could not record the run', error);
    }
  };

  /** Snapshot of the match at a safe checkpoint (start of a turn, after a purchase). Never mid-animation. */
  const saveCheckpoint = () => {
    const s = stateRef.current;
    const tally = tallyRef.current;
    if (!tally || (s.gameState !== 'PLAYER_TURN' && s.gameState !== 'DEALER_TURN')) return;
    if (s.player.health <= 0 || s.dealer.health <= 0 || s.chambers.length !== 6) return;
    if (s.chambers.every((c) => c.isSpent) || s.chambers[s.currentChamberIndex]?.isSpent) return;
    const match: SavedMatch = {
      branch: s.branch,
      difficulty: s.difficulty,
      daily: dailyRef.current,
      initialSeed: s.initialSeed,
      rngSeed: s.rngSeed,
      roundsSurvived: s.roundsSurvived,
      bloodCurrency: s.bloodCurrency,
      player: { health: s.player.health, maxHealth: s.player.maxHealth, items: [...s.player.items] },
      dealer: { health: s.dealer.health, maxHealth: s.dealer.maxHealth, items: [...s.dealer.items] },
      chambers: s.chambers.map((c) => ({ ...c })),
      currentChamberIndex: s.currentChamberIndex,
      turn: s.gameState === 'DEALER_TURN' ? 'dealer' : 'player',
      doubleDamageActive: s.doubleDamageActive,
      playerHalveNextHit: s.playerHalveNextHit,
      dealerHalveNextHit: s.dealerHalveNextHit,
      playerDamageReductionMs: remainingMs(s.playerDamageReductionEnd),
      dealerDamageReductionMs: remainingMs(s.dealerDamageReductionEnd),
      retaliationActive: s.retaliationActive,
      dealerKnownShell: dealerKnownShellRef.current,
      dialogue: dialogue.snapshot(),
      tally: { ...tally, items: { ...tally.items } },
    };
    writeSave(match, coreVersion);
  };

  /**
   * Resumes the saved match at the table, at the start of the turn it was saved on (no club walk, nothing
   * mid-animation). Returns false (and leaves the save discarded) when it is missing or incompatible.
   */
  const resumeMatch = async (): Promise<boolean> => {
    if (!(await initCore())) return false;
    const loaded = loadSave(coreVersion);
    if (loaded.status !== 'ok') return false;
    const m = loaded.save.match;
    playStartAudio();
    const now = Date.now();
    stateRef.current = { ...stateRef.current, initialSeed: m.initialSeed, rngSeed: m.rngSeed };
    dailyRef.current = m.daily;
    // Play time continues from where it stopped: shift the start so `now - startedAt` excludes the time away.
    const elapsed = Math.max(0, loaded.save.savedAt - m.tally.startedAt);
    tallyRef.current = { ...m.tally, items: { ...m.tally.items }, startedAt: now - elapsed };
    reseedGameDialogue(dialogue, m.initialSeed);
    if (m.dialogue) dialogue.restore(m.dialogue as Parameters<typeof dialogue.restore>[0]);
    dealerItemsUsedThisTurnRef.current = 0;
    dealerKnownShellRef.current = m.dealerKnownShell;
    cylinderEmptyRef.current = false;
    startAmbientDrone();
    clearDialogue();
    updateState({
      difficulty: m.difficulty,
      branch: m.branch,
      gameState: 'LOADING',
      chambers: m.chambers,
      currentChamberIndex: m.currentChamberIndex,
      player: m.player,
      dealer: m.dealer,
      bloodLevel: 0,
      roundsSurvived: m.roundsSurvived,
      bloodCurrency: m.bloodCurrency,
      matchRound: m.tally.rounds,
      doubleDamageActive: m.doubleDamageActive,
      retaliationActive: m.retaliationActive,
      playerHalveNextHit: m.playerHalveNextHit,
      dealerHalveNextHit: m.dealerHalveNextHit,
      playerDamageReductionEnd: m.playerDamageReductionMs ? now + m.playerDamageReductionMs : null,
      dealerDamageReductionEnd: m.dealerDamageReductionMs ? now + m.dealerDamageReductionMs : null,
      shooter: null,
      target: null,
      activeItemType: null,
      activeItemUser: null,
    });
    await wait(2200);
    if (stateRef.current.gameState !== 'LOADING') return true;
    if (m.turn === 'player') playerTurnSinceRef.current = Date.now();
    updateState({ gameState: m.turn === 'player' ? 'PLAYER_TURN' : 'DEALER_TURN' });
    return true;
  };

  const completeEscape = useCallback(() => {
    recordMatchEnd(true);
    stopAmbientDrone();
    clearDialogue();
    if (stateRef.current.branch === 'REVAMPED') {
      markRevampedCompleted();
      try {
        window.dispatchEvent(new CustomEvent('rr-revamped-completed'));
      } catch {}
    }
    updateState({
      gameState: 'VICTORY',
      activeItemType: null,
      activeItemUser: null,
    });
  }, [clearDialogue, updateState]);

  const failEscape = useCallback(() => {
    recordMatchEnd(false);
    stopAmbientDrone();
    clearDialogue();
    updateState({
      gameState: 'GAME_OVER',
      player: { ...stateRef.current.player, health: 0 },
      activeItemType: null,
      activeItemUser: null,
    });
  }, [clearDialogue, updateState]);

  const returnToMenu = useCallback(() => {
    stopAmbientDrone();
    clearDialogue();
    updateState({
      gameState: 'MENU',
      activeItemType: null,
      activeItemUser: null,
    });
  }, [clearDialogue, updateState]);

  const checkRoundOver = async () => {
    const s = stateRef.current;
    if (s.player.health <= 0 || s.dealer.health <= 0) {
      stopAmbientDrone();
      const isPlayerWin = s.player.health > 0 && s.dealer.health <= 0;
      // The duel is decided: the checkpoint must not offer it again. A death is a recorded loss now;
      // a win is recorded when the getaway ends (completeEscape / failEscape).
      clearSave();
      if (!isPlayerWin) recordMatchEnd(false);
      sayEvent(
        { type: 'DYING', actor: isPlayerWin ? 'dealer' : 'player' },
        {
          force: true,
          sticky: true,
          patch: {
            gameState: 'GAME_OVER',
            roundsSurvived: isPlayerWin ? s.roundsSurvived + 1 : s.roundsSurvived,
            activeItemType: null,
            activeItemUser: null,
          },
        }
      );
      if (isPlayerWin) {
        await wait(2600);
        if (
          stateRef.current.gameState === 'GAME_OVER' &&
          stateRef.current.player.health > 0 &&
          stateRef.current.dealer.health <= 0
        ) {
          clearDialogue();
          updateState({
            gameState: 'ESCAPING',
          });
          sayEvent({ type: 'VICTORY', actor: 'player' }, { minCooldownMs: 0 });
        }
      }
      return true;
    }
    
    if (cylinderEmptyRef.current) {
      sayEvent(
        { type: 'CYLINDER_EMPTY' },
        {
          minCooldownMs: 2500,
          patch: { gameState: 'ROUND_OVER' },
        }
      );
      await wait(1600);
      await startRound();
      return true;
    }
    return false;
  };

  const advanceChamber = () => {
    dealerKnownShellRef.current = null;
    updateState({
      currentChamberIndex: (stateRef.current.currentChamberIndex + 1) % Math.max(1, stateRef.current.chambers.length)
    });
  };

  const passTurn = (currentTurn: 'player' | 'dealer') => {
    dealerItemsUsedThisTurnRef.current = 0;
    if (currentTurn === 'player') {
      sayEvent(
        { type: 'DEALER_TURN', actor: 'dealer' },
        {
          minCooldownMs: 4200,
          patch: { gameState: 'DEALER_TURN' },
        }
      );
    } else {
      playerTurnSinceRef.current = Date.now();
      sayEvent(
        { type: 'PLAYER_TURN', actor: 'player' },
        {
          minCooldownMs: 4200,
          patch: { gameState: 'PLAYER_TURN' },
        }
      );
    }
  };

  const fireGun = async (target: 'player' | 'dealer', shooter: 'player' | 'dealer') => {
    const sInit = stateRef.current;

    // The Rust core decides what the shot does; animation, audio and speech
    // below only play it back on the existing schedule.
    let result: ReturnType<typeof resolveCoreShot>;
    try {
      result = resolveCoreShot({
        branch: sInit.branch,
        difficulty: sInit.difficulty,
        chambers: sInit.chambers,
        currentChamberIndex: sInit.currentChamberIndex,
        player: sInit.player,
        dealer: sInit.dealer,
        shooter,
        target,
        doubleDamageActive: sInit.doubleDamageActive,
        playerDamageReductionActive: Boolean(sInit.playerDamageReductionEnd && Date.now() < sInit.playerDamageReductionEnd),
        dealerDamageReductionActive: Boolean(sInit.dealerDamageReductionEnd && Date.now() < sInit.dealerDamageReductionEnd),
        playerHalveNextHit: sInit.playerHalveNextHit,
        dealerHalveNextHit: sInit.dealerHalveNextHit,
        bloodCurrency: sInit.bloodCurrency,
      });
    } catch (error) {
      reportCoreError(error);
      return;
    }
    const effectiveTarget = result.effectiveTarget;

    clearDialogue();
    updateState({ 
      gameState: 'SHOOTING',
      shooter,
      target: effectiveTarget,
      ...(shooter === 'dealer' ? { retaliationActive: false } : {})
    });
    sayEvent(
      { type: 'AIM', actor: shooter, target: effectiveTarget },
      { minCooldownMs: 0, clearIfSkipped: false }
    );

    await wait(1500);

    const updatedState = stateRef.current;
    cylinderEmptyRef.current = result.cylinderEmpty;
    if (tallyRef.current) {
      tallyShot(tallyRef.current, {
        shooter,
        target: effectiveTarget,
        live: result.chamberWasLive,
        bloodGain: result.bloodCurrency - sInit.bloodCurrency,
      });
    }
    const shotPatch: Partial<CoreState> = {
      chambers: result.chambers,
      player: result.player,
      dealer: result.dealer,
      bloodCurrency: result.bloodCurrency,
      doubleDamageActive: result.doubleDamageActive,
      playerHalveNextHit: result.playerHalveNextHit,
      dealerHalveNextHit: result.dealerHalveNextHit,
    };

    if (result.chamberWasLive) {
      playGunshot();
      vibrateGamepad(effectiveTarget === 'player' ? 'strong' : 'burst');
      void wait(150).then(() => playBloodSplatter());
      updateState({ ...shotPatch, message: "", bloodLevel: 100 });
      
      void wait(500).then(() => updateState({ bloodLevel: 0 }));
      
      const isDeadlyToPlayer = effectiveTarget === 'player' && stateRef.current.player.health <= 0;
      const isDeadlyToDealer = effectiveTarget === 'dealer' && stateRef.current.dealer.health <= 0;

      if (!isDeadlyToPlayer && !isDeadlyToDealer) {
        const hitCtx = buildDialogueContext({ chambers: result.chambers, player: result.player, dealer: result.dealer });
        const selfShot = shooter === effectiveTarget;
        const shotEvent: DialogueEvent = {
          type: selfShot ? 'LIVE_HIT_SELF' : 'LIVE_HIT_OTHER',
          actor: shooter,
          target: effectiveTarget,
          damage: result.damage,
        };
        // Record the shot (streaks, mood), then react to the most specific thing that happened.
        dialogue.observe(shotEvent, hitCtx);
        const tourniquetAbsorbed = effectiveTarget === 'player'
          ? sInit.playerHalveNextHit && !result.playerHalveNextHit
          : sInit.dealerHalveNextHit && !result.dealerHalveNextHit;
        const victimState = effectiveTarget === 'player' ? result.player : result.dealer;
        const victimLow = victimState.health / Math.max(1, victimState.maxHealth) <= 0.35;
        let reaction: DialogueEvent = shotEvent;
        if (tourniquetAbsorbed) {
          reaction = { type: 'TOURNIQUET_ABSORBED', actor: effectiveTarget, target: effectiveTarget, damage: result.damage };
          dialogue.observe(reaction, hitCtx);
        } else if (victimLow) {
          reaction = { type: 'LOW_HP', actor: effectiveTarget, target: effectiveTarget, damage: result.damage };
        }
        sayEvent(reaction, { minCooldownMs: 600, skipObserve: true, ctx: hitCtx });
      }

      await wait((isDeadlyToPlayer || isDeadlyToDealer) ? 300 : 1200);

      advanceChamber();
      if (await checkRoundOver()) return;
      
      passTurn(shooter);
    } else {
      playEmptyClick();
      vibrateGamepad('weak');

      const blankPatch: Partial<CoreState> = {
        ...shotPatch,
        retaliationActive: result.retaliationActive || updatedState.retaliationActive,
      };

      const blankSelf = shooter === effectiveTarget;
      sayEvent(
        {
          type: blankSelf ? 'BLANK_ON_SELF' : 'BLANK_ON_OTHER',
          actor: shooter,
          target: effectiveTarget,
        },
        {
          minCooldownMs: 600,
          patch: blankPatch,
          ctx: buildDialogueContext({ chambers: result.chambers, player: result.player, dealer: result.dealer }),
        }
      );

      await wait(1150);
      
      advanceChamber();
      if (await checkRoundOver()) return;
      
      if (result.retainsTurn) {
        if (shooter === 'player') playerTurnSinceRef.current = Date.now();
        sayEvent(
          { type: 'CONTINUE_TURN', actor: shooter },
          {
            minCooldownMs: 4200,
            patch: { gameState: shooter === 'player' ? 'PLAYER_TURN' : 'DEALER_TURN' },
          }
        );
      } else {
        passTurn(shooter);
      }
    }
  };

  const useItem = async (itemIndex: number, user: 'player' | 'dealer') => {
    const sInit = stateRef.current;
    const targetPlayer = user === 'player' ? sInit.player : sInit.dealer;
    const requestedItem = targetPlayer.items[itemIndex];
    if (!requestedItem) return;
    if (sInit.branch === 'CLASSIC' && requestedItem === 'SCALPEL') return;

    // The Rust core applies the item (and removes it from the inventory).
    // Its effects are shown after the use animation delay below.
    let res: ReturnType<typeof resolveCoreItem>;
    try {
      res = resolveCoreItem({
        branch: sInit.branch,
        chambers: sInit.chambers,
        currentChamberIndex: sInit.currentChamberIndex,
        player: sInit.player,
        dealer: sInit.dealer,
        user,
        itemIndex,
        doubleDamageActive: sInit.doubleDamageActive,
        playerDamageReductionEnd: sInit.playerDamageReductionEnd,
        dealerDamageReductionEnd: sInit.dealerDamageReductionEnd,
        playerHalveNextHit: sInit.playerHalveNextHit,
        dealerHalveNextHit: sInit.dealerHalveNextHit,
        nowMs: Date.now(),
      });
    } catch (error) {
      reportCoreError(error);
      return;
    }
    const item = res.item;
    if (tallyRef.current) tallyItem(tallyRef.current, user, item);

    updateState({
      gameState: 'ITEM_USE',
      activeItemType: requestedItem,
      activeItemUser: user,
    });
    playItemSound();
    
    const s = stateRef.current;
    const resUser = user === 'player' ? res.player : res.dealer;
    if (user === 'player') {
      updateState({ player: { ...s.player, items: resUser.items } });
    } else {
      dealerItemsUsedThisTurnRef.current += 1;
      updateState({ dealer: { ...s.dealer, items: resUser.items } });
    }

    sayEvent(
      { type: 'ITEM_USED', actor: user, item },
      {
        minCooldownMs: 4200,
        chance: (item === 'RAZORBLADE' || item === 'PENTAGRAM') ? 0.45 : undefined,
      }
    );
    
    await wait(1000);
    
    const s2 = stateRef.current;
    const chamber = s2.chambers[s2.currentChamberIndex];

    // Apply the core's outcome. The razorblade's chamber change is revealed
    // after its blood animation, so it is deferred below.
    const effectPatch: Partial<CoreState> = {
      currentChamberIndex: res.currentChamberIndex,
      player: res.player,
      dealer: res.dealer,
      playerDamageReductionEnd: res.playerDamageReductionEnd,
      dealerDamageReductionEnd: res.dealerDamageReductionEnd,
      playerHalveNextHit: res.playerHalveNextHit,
      dealerHalveNextHit: res.dealerHalveNextHit,
    };
    if (item === 'RAZORBLADE') {
      updateState({ ...effectPatch, doubleDamageActive: s2.doubleDamageActive, bloodLevel: user === 'player' ? 180 : s2.bloodLevel });
    } else {
      updateState({ ...effectPatch, chambers: res.chambers, doubleDamageActive: res.doubleDamageActive });
    }
    cylinderEmptyRef.current = res.cylinderEmpty;
    if (item === 'PLIERS') dealerKnownShellRef.current = null;
    if (user === 'dealer' && res.dealerKnownShell !== null) {
      dealerKnownShellRef.current = res.dealerKnownShell;
    }
    
    let waitTime = 2200;
    const resultCtx = () => buildDialogueContext({ chambers: res.chambers, player: res.player, dealer: res.dealer });
    // After-effect remark. Player-side mirror/pliers/razor results carry information, so they always speak.
    const remark = (
      variant: string | undefined,
      options: { chance?: number; force?: boolean; minCooldownMs?: number }
    ) => {
      sayEvent(
        { type: 'ITEM_RESULT', actor: user, item, variant },
        { clearIfSkipped: false, ctx: resultCtx(), ...options }
      );
    };

    switch (item) {
      case 'MIRROR': {
        // Only the player's own mirror speaks the truth; the Dealer's stays vague.
        let variant: string | undefined;
        if (user === 'player') {
          if (s2.branch === 'CLASSIC') {
            const flippedIdx = res.chambers.findIndex((c, i) => c.isLive && !s2.chambers[i].isLive);
            if (flippedIdx !== -1 && flippedIdx !== s2.currentChamberIndex) {
              variant = chamber.isLive ? 'flipOtherLive' : 'flipOtherBlank';
            } else if (flippedIdx === s2.currentChamberIndex) {
              variant = 'flipCurrent';
            } else {
              variant = 'allLive';
            }
          } else {
            variant = chamber.isLive ? 'live' : 'blank';
          }
        }
        remark(variant, user === 'player'
          ? { force: true }
          : { chance: 0.55, minCooldownMs: 2500 });
        break;
      }
      case 'PLIERS':
        remark(chamber.isLive ? 'live' : 'blank', { chance: 0.45, minCooldownMs: 3200 });
        break;
      case 'WHISKEY':
      case 'TOURNIQUET':
        remark(undefined, { chance: 0.26, minCooldownMs: 3600 });
        break;
      case 'PENTAGRAM':
        remark(undefined, { chance: 0.55, minCooldownMs: 2400 });
        break;
      case 'CIGARETTE':
        remark(undefined, { chance: 0.28, minCooldownMs: 3600 });
        waitTime = 3600;
        break;
      case 'SCALPEL':
        remark(undefined, { chance: 0.38, minCooldownMs: 3200 });
        waitTime = 3800;
        break;
      case 'DEFIBRILLATOR':
      case 'SYRINGE':
        remark(undefined, { chance: 0.34, minCooldownMs: 3200 });
        break;
      case 'MEDKIT':
        remark(undefined, { chance: 0.36, minCooldownMs: 3200 });
        waitTime = 5650;
        break;
      case 'RAZORBLADE': {
        remark('cut', { chance: 0.45, minCooldownMs: 2600 });
        if (user === 'player') vibrateGamepad('jolt', { duration: 400 });

        void wait(50).then(() => { playBloodSplatter(); if (user === 'player') vibrateGamepad('burst'); });
        void wait(150).then(() => { playEmptyClick(); if (user === 'player') vibrateGamepad('click'); });
        void wait(250).then(() => { playBloodSplatter(); if (user === 'player') vibrateGamepad('strong'); });

        await wait(1000);

        updateState({ chambers: res.chambers, doubleDamageActive: res.doubleDamageActive });
        remark(chamber.isLive ? 'live' : 'blank', { chance: 0.6, minCooldownMs: 2400 });
        void wait(1500).then(() => updateState({ bloodLevel: 0 }));
        break;
      }
    }
    
    await wait(waitTime);

    // Pliers can eject the last shell: the core reports it and the round reloads.
    if (res.cylinderEmpty) {
      await checkRoundOver();
      return;
    }

    if (user === 'player') playerTurnSinceRef.current = Date.now();
    sayEvent(
      { type: 'ITEM_FINISH', actor: user },
      {
        minCooldownMs: 4800,
        chance: 0.2,
        patch: {
          gameState: user === 'player' ? 'PLAYER_TURN' : 'DEALER_TURN',
          activeItemType: null,
          activeItemUser: null,
        },
      }
    );
  };

  // Checkpoint: the start of every player / Dealer turn (the state is settled, nothing is animating).
  useEffect(() => {
    if (state.gameState === 'PLAYER_TURN' || state.gameState === 'DEALER_TURN') saveCheckpoint();
    // saveCheckpoint only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.gameState]);

  // Spontaneous idle hesitation taunt if the player stares at the table too long
  useEffect(() => {
    if (isPaused || state.gameState !== 'PLAYER_TURN') return;
    const delayMs = 6800 + Math.random() * 4400;
    const timer = setTimeout(() => {
      if (isPausedRef.current || stateRef.current.gameState !== 'PLAYER_TURN') return;
      if (stateRef.current.message) return;
      const since = playerTurnSinceRef.current || Date.now();
      sayEvent(
        { type: 'IDLE', actor: 'player' },
        {
          minCooldownMs: 5500,
          clearIfSkipped: false,
          ctx: buildDialogueContext({ hesitationMs: Date.now() - since }),
        }
      );
    }, delayMs);
    return () => clearTimeout(timer);
  }, [state.gameState, state.turnSequence, isPaused, sayEvent]);

  // Dealer AI effect trigger
  const aiRef = useRef(false);
  
  useEffect(() => {
    if (isPaused) return;
    if (state.gameState === 'DEALER_TURN' && !aiRef.current) {
      aiRef.current = true;
      const playDealerTurn = async () => {
        const s = stateRef.current;
        if (s.gameState !== 'DEALER_TURN') {
           aiRef.current = false;
           return;
        }

        await wait(850);

        const currentRef = stateRef.current;
        if (currentRef.gameState !== 'DEALER_TURN') {
           aiRef.current = false;
           return;
        }

        const myItems = currentRef.dealer.items;
        const lCount = currentRef.chambers.filter(c => c.isLive && !c.isSpent).length;
        const bCount = currentRef.chambers.filter(c => !c.isLive && !c.isSpent).length;

        sayEvent(
          { type: 'DEALER_THINKING', actor: 'dealer' },
          {
            minCooldownMs: 4600,
            clearIfSkipped: false,
          }
        );
        await wait(320);

        const latestRef = stateRef.current;
        if (latestRef.gameState !== 'DEALER_TURN') {
           aiRef.current = false;
           return;
        }

        const now = Date.now();
        const dealerReduction = Boolean(latestRef.dealerDamageReductionEnd && now < latestRef.dealerDamageReductionEnd);
        let decision: { action: 'USE_ITEM'; itemIndex: number } | { action: 'SHOOT'; target: 'player' | 'dealer' };
        try {
          if (latestRef.branch === 'CLASSIC') {
            const [itemRoll, mirrorRoll] = rollUnitFloats(2);
            decision = decideCoreClassicDealer({
              difficulty: latestRef.difficulty || 'NORMAL',
              dealer: latestRef.dealer,
              player: latestRef.player,
              liveCount: lCount,
              blankCount: bCount,
              knownCurrentShell: dealerKnownShellRef.current,
              dealerDamageReductionActive: dealerReduction,
              dealerHalveNextHit: latestRef.dealerHalveNextHit,
              itemsUsedThisTurn: dealerItemsUsedThisTurnRef.current,
              itemRoll,
              mirrorRoll,
            });
          } else {
            const rolls = rollUnitFloats(24);
            let cursor = 0;
            decision = decideDealerMove({
              difficulty: latestRef.difficulty || 'NORMAL',
              branch: latestRef.branch || 'REVAMPED',
              dealer: latestRef.dealer,
              player: latestRef.player,
              liveCount: lCount,
              blankCount: bCount,
              knownCurrentShell: dealerKnownShellRef.current,
              doubleDamageActive: latestRef.doubleDamageActive,
              retaliationActive: latestRef.retaliationActive,
              dealerDamageReductionActive: dealerReduction,
              playerDamageReductionActive: Boolean(
                latestRef.playerDamageReductionEnd && now < latestRef.playerDamageReductionEnd
              ),
              dealerHalveNextHit: latestRef.dealerHalveNextHit,
              playerHalveNextHit: latestRef.playerHalveNextHit,
              itemsUsedThisTurn: dealerItemsUsedThisTurnRef.current,
              rng: () => (cursor < rolls.length ? rolls[cursor++] : Math.random()),
            });
          }
        } catch (error) {
          aiRef.current = false;
          reportCoreError(error);
          return;
        }

        aiRef.current = false;
        if (
          decision.action === 'USE_ITEM' &&
          decision.itemIndex >= 0 &&
          decision.itemIndex < myItems.length
        ) {
          useItem(decision.itemIndex, 'dealer');
          return;
        }

        const target =
          decision.action === 'SHOOT' ? decision.target : 'player';
        fireGun(target, 'dealer');
      };

      playDealerTurn();
    }
  }, [state.gameState, state.turnSequence, isPaused]); // Trigger on every state update while dealer turn matches

  const buyItem = (itemType: ItemType, cost: number) => {
      if (stateRef.current.branch === 'CLASSIC' && itemType === 'SCALPEL') return;
      if (stateRef.current.bloodCurrency >= cost && stateRef.current.player.items.length < 8) {
          const p = stateRef.current.player;
          updateState({
              bloodCurrency: stateRef.current.bloodCurrency - cost,
              player: { ...p, items: [...p.items, itemType] }
          });
          sayEvent(
            { type: 'SHOP', actor: 'player', item: itemType, cost },
            { minCooldownMs: 3000, clearIfSkipped: false }
          );
          // A purchase is a checkpoint too (the shop is only reachable on the player's turn).
          saveCheckpoint();
      }
  };

  return {
    ...state,
    liveCount,
    blankCount,
    startGame,
    resumeMatch,
    enterTableFromExploration,
    completeEscape,
    failEscape,
    returnToMenu,
    coreStatus,
    coreError,
    retryCore: initCore,
    fireGun,
    useItem,
    buyItem,
    dialogue,
  };
};
