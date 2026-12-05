import { useState, useRef, useEffect, useCallback } from 'react';
import { GameState, GameBranch, Chamber, PlayerState, ItemType, Difficulty } from '../types';
import { DEADLY_QUOTES, getRandomItemsByDifficulty, ROULETTE_DIALOGUE, isRevampedCompleted, markRevampedCompleted } from '../gameData';
import { playStartAudio, startAmbientDrone, stopAmbientDrone, playGunshot, playEmptyClick, playItemSound, playBloodSplatter } from '../audio';
import { vibrateGamepad } from '../controller';
import { decideDealerMove } from '../ai/tacticalEngine';

const INITIAL_HEALTH = 100;
const DAMAGE_PER_SHOT = 35;
const CYLINDER_SIZE = 6;

const generateChambers = (numLive: number): Chamber[] => {
  const chambers = Array(CYLINDER_SIZE).fill({ isLive: false, isSpent: false });
  let placed = 0;
  while (placed < numLive) {
    const idx = Math.floor(Math.random() * CYLINDER_SIZE);
    if (!chambers[idx].isLive) {
      chambers[idx] = { isLive: true, isSpent: false };
      placed++;
    }
  }
  return chambers;
};


const getClassicSelfDamage = (difficulty: Difficulty): number => {
  switch (difficulty) {
    case 'NORMAL': return 25;
    case 'HARD': return 20;
    case 'VERY_HARD': return 15;
    case 'NIGHTMARE': return 12;
  }
};

const getClassicLiveCount = (difficulty: Difficulty): number => {
  switch (difficulty) {
    case 'NORMAL': return Math.floor(Math.random() * 2) + 1; // 1-2 live rounds
    case 'HARD': return Math.floor(Math.random() * 3) + 1; // 1-3 live rounds
    case 'VERY_HARD': return Math.floor(Math.random() * 3) + 2; // 2-4 live rounds
    case 'NIGHTMARE': return Math.floor(Math.random() * 3) + 2; // 2-4 live rounds
  }
};

const getRevampedLiveCount = (difficulty: Difficulty): number => {
  switch (difficulty) {
    case 'NORMAL': return Math.floor(Math.random() * 3) + 1; // 1-3 live rounds
    case 'HARD': return Math.floor(Math.random() * 4) + 1; // 1-4 live rounds
    case 'VERY_HARD': return Math.floor(Math.random() * 3) + 2; // 2-4 live rounds
    case 'NIGHTMARE': return Math.floor(Math.random() * 3) + 2; // 2-4 live rounds
  }
};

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
}

const pickDialogue = (lines: string[], lastLine?: string): string => {
  if (lines.length === 0) return '';
  if (lines.length === 1) return lines[0];
  const filtered = lastLine ? lines.filter(l => l !== lastLine) : lines;
  const pool = filtered.length > 0 ? filtered : lines;
  return pool[Math.floor(Math.random() * pool.length)] || '';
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
    activeItemUser: null
  });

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
  
  const updateState = useCallback((patch: Partial<CoreState>) => {
    stateRef.current = { ...stateRef.current, ...patch, turnSequence: stateRef.current.turnSequence + 1 };
    setState(stateRef.current);
  }, []);

  const clearDialogue = useCallback(() => {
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
    options?: { autoClearMs?: number; patch?: Partial<CoreState> }
  ) => {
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
    const autoClearMs = options?.autoClearMs ?? 4200;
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

  const maybeSpeak = useCallback((
    chance: number,
    speaker: string,
    lines: string[],
    options?: { minCooldownMs?: number; autoClearMs?: number; clearIfSkipped?: boolean; patch?: Partial<CoreState> }
  ) => {
    const minCooldown = options?.minCooldownMs ?? 3800;
    const elapsed = Date.now() - lastSpokenAtRef.current;
    const shouldSpeak = lines.length > 0 && elapsed >= minCooldown && Math.random() < chance;
    if (shouldSpeak) {
      const picked = pickDialogue(lines, lastSpokenTextRef.current);
      speakLine(speaker, picked, { autoClearMs: options?.autoClearMs ?? 4000, patch: options?.patch });
      return true;
    }
    if (options?.clearIfSkipped !== false) {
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
  }, [speakLine, updateState]);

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
    const isClassic = stateRef.current.branch === 'CLASSIC';
    const live = isClassic
      ? getClassicLiveCount(stateRef.current.difficulty)
      : getRevampedLiveCount(stateRef.current.difficulty);
    const newChambers = generateChambers(live);
    
    maybeSpeak(
      initialLoading ? 0.68 : 0.38,
      'THE DEALER',
      ROULETTE_DIALOGUE.LOAD_CYLINDER,
      {
        minCooldownMs: 0,
        autoClearMs: 3600,
        patch: {
          chambers: newChambers,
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
       const dealerRefillCount = (diff === 'NORMAL' || (isClassic && diff === 'HARD')) ? 1 : 2;
       updateState({
         player: { ...p, items: [...p.items, ...getRandomItemsByDifficulty(2, diff, 'player', branch)].slice(0, 8) },
         dealer: { ...d, items: [...d.items, ...getRandomItemsByDifficulty(dealerRefillCount, diff, 'dealer', branch)].slice(0, 8) }
       });
    }

    await wait(2200);
    if (stateRef.current.gameState !== 'LOADING') return;
    maybeSpeak(
      0.28,
      'THE DEALER',
      isClassic ? ROULETTE_DIALOGUE.PLAYER_TURN_CLASSIC : ROULETTE_DIALOGUE.PLAYER_TURN,
      {
        minCooldownMs: 4200,
        autoClearMs: 3600,
        patch: { gameState: 'PLAYER_TURN' },
      }
    );
  };

  const startGame = async (
    difficulty: Difficulty = 'NORMAL',
    nextRound = false,
    branch: GameBranch = stateRef.current.branch || 'REVAMPED',
    skipClubWalk = false
  ) => {
    playStartAudio();

    const requestedBranch: GameBranch =
      branch === 'CLASSIC' && !isRevampedCompleted() ? 'REVAMPED' : branch;
    const isClassic = requestedBranch === 'CLASSIC';
    let pHealth = 100, pItems = 3, dHealth = 100, dItems = 2;
    switch(difficulty) {
      case 'NORMAL':
        pHealth = 100; pItems = 3;
        dHealth = 100; dItems = 2;
        break;
      case 'HARD':
        pHealth = 75; pItems = 2;
        dHealth = 125; dItems = isClassic ? 3 : 4;
        break;
      case 'VERY_HARD':
        pHealth = 50; pItems = 1;
        dHealth = isClassic ? 140 : 150; dItems = isClassic ? 4 : 5;
        break;
      case 'NIGHTMARE':
        pHealth = 45; pItems = 1;
        dHealth = isClassic ? 145 : 155; dItems = 4;
        break;
    }

    const isNextRound = nextRound || (stateRef.current.gameState === 'GAME_OVER' && stateRef.current.player.health > 0);
    const currentItems = isNextRound
      ? stateRef.current.player.items
      : getRandomItemsByDifficulty(pItems, difficulty, 'player', requestedBranch);
    const dealerItems = getRandomItemsByDifficulty(dItems, difficulty, 'dealer', requestedBranch);

    updateState({
      difficulty,
      branch: requestedBranch,
      chambers: !isNextRound && !skipClubWalk ? [] : stateRef.current.chambers,
      player: { health: pHealth, maxHealth: pHealth, items: currentItems },
      dealer: { health: dHealth, maxHealth: dHealth, items: dealerItems },
      bloodLevel: 0,
      roundsSurvived: isNextRound ? stateRef.current.roundsSurvived : 0,
      bloodCurrency: isNextRound ? stateRef.current.bloodCurrency : 0,
      turnSequence: 0,
      doubleDamageActive: null,
      retaliationActive: false,
      playerDamageReductionEnd: null,
      dealerDamageReductionEnd: null,
      shooter: null,
      target: null,
      activeItemType: null,
      activeItemUser: null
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

  const completeEscape = useCallback(() => {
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
      speakLine(
        'THE DEALER',
        pickDialogue(
          isPlayerWin ? ROULETTE_DIALOGUE.DEALER_DYING : ROULETTE_DIALOGUE.PLAYER_DYING,
          lastSpokenTextRef.current
        ),
        {
          autoClearMs: 0,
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
        }
      }
      return true;
    }
    
    if (s.chambers.every(c => c.isSpent)) {
      maybeSpeak(
        0.52,
        'THE DEALER',
        ROULETTE_DIALOGUE.CYLINDER_EMPTY,
        {
          minCooldownMs: 2500,
          autoClearMs: 3200,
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
      currentChamberIndex: (stateRef.current.currentChamberIndex + 1) % CYLINDER_SIZE
    });
  };

  const passTurn = (currentTurn: 'player' | 'dealer') => {
    dealerItemsUsedThisTurnRef.current = 0;
    const s = stateRef.current;
    const isClassic = s.branch === 'CLASSIC';
    const tenseMoment = s.retaliationActive || s.player.health <= 40 || s.dealer.health <= 40;
    const speakChance = tenseMoment ? 0.38 : 0.22;

    if (currentTurn === 'player') {
      maybeSpeak(
        speakChance,
        'THE DEALER',
        ROULETTE_DIALOGUE.DEALER_TURN,
        {
          minCooldownMs: 4200,
          autoClearMs: 3500,
          patch: { gameState: 'DEALER_TURN' },
        }
      );
    } else {
      maybeSpeak(
        speakChance,
        'THE DEALER',
        isClassic ? ROULETTE_DIALOGUE.PLAYER_TURN_CLASSIC : ROULETTE_DIALOGUE.PLAYER_TURN,
        {
          minCooldownMs: 4200,
          autoClearMs: 3600,
          patch: { gameState: 'PLAYER_TURN' },
        }
      );
    }
  };

  const fireGun = async (target: 'player' | 'dealer', shooter: 'player' | 'dealer') => {
    const sInit = stateRef.current;
    const isClassic = sInit.branch === 'CLASSIC';
    const effectiveTarget = isClassic ? shooter : target;

    clearDialogue();
    updateState({ 
      gameState: 'SHOOTING',
      shooter,
      target: effectiveTarget,
      ...(shooter === 'dealer' ? { retaliationActive: false } : {})
    });
    const s = stateRef.current;
    const chamber = s.chambers[s.currentChamberIndex];
    
    await wait(1500);

    // Mark spent after the trigger pull delay when the round is actually fired
    const updatedState = stateRef.current;
    const newChambers = [...updatedState.chambers];
    newChambers[updatedState.currentChamberIndex] = { ...chamber, isSpent: true, isEjected: false };
    updateState({ chambers: newChambers });

    if (chamber.isLive) {
      playGunshot();
      vibrateGamepad(effectiveTarget === 'player' ? 'strong' : 'burst');
      void wait(150).then(() => playBloodSplatter());
      updateState({ message: "", bloodLevel: 100 });
      
      let damage = isClassic
        ? (effectiveTarget === 'player' ? getClassicSelfDamage(updatedState.difficulty) : DAMAGE_PER_SHOT)
        : (effectiveTarget === shooter ? (DAMAGE_PER_SHOT * 2) : DAMAGE_PER_SHOT);
      
      const wasDouble = updatedState.doubleDamageActive === shooter;
      if (updatedState.doubleDamageActive) {
          if (wasDouble) {
            damage *= 2;
          }
          updateState({ doubleDamageActive: null }); // clear buff
      }
      
      let damageReduction = 0;
      if (effectiveTarget === 'player' && updatedState.playerDamageReductionEnd && Date.now() < updatedState.playerDamageReductionEnd) {
          damageReduction = 30;
      } else if (effectiveTarget === 'dealer' && updatedState.dealerDamageReductionEnd && Date.now() < updatedState.dealerDamageReductionEnd) {
          damageReduction = 30;
      }
      
      damage = Math.max(0, damage - damageReduction);

      if (effectiveTarget === 'player') {
        const p = updatedState.player;
        // On Nightmare, prevent the Dealer from one-shotting an uninjured player (> 35 HP) even with 2x buffs
        if (
          updatedState.difficulty === 'NIGHTMARE' &&
          !isClassic &&
          shooter === 'dealer' &&
          p.health > DAMAGE_PER_SHOT &&
          damage >= p.health
        ) {
          damage = p.health - 5;
        }
        const remainingHp = Math.max(0, p.health - damage);
        updateState({
          player: { ...p, health: remainingHp },
          bloodCurrency: (isClassic && remainingHp > 0) ? updatedState.bloodCurrency + 10 : updatedState.bloodCurrency
        });
      } else {
        const d = updatedState.dealer;
        const bloodGain = shooter === 'player' ? (wasDouble ? 40 : 25) : (isClassic ? 25 : 0);
        updateState({ 
            dealer: { ...d, health: Math.max(0, d.health - damage) },
            bloodCurrency: updatedState.bloodCurrency + bloodGain 
        });
      }
      
      void wait(500).then(() => updateState({ bloodLevel: 0 }));
      
      const isDeadlyToPlayer = effectiveTarget === 'player' && stateRef.current.player.health <= 0;
      const isDeadlyToDealer = effectiveTarget === 'dealer' && stateRef.current.dealer.health <= 0;

      if (!isDeadlyToPlayer && !isDeadlyToDealer) {
        const isLowPlayerHp = effectiveTarget === 'player' && stateRef.current.player.health <= 45;
        maybeSpeak(
          isLowPlayerHp ? 0.85 : 0.65,
          'THE DEALER',
          effectiveTarget === 'dealer'
            ? ROULETTE_DIALOGUE.LIVE_HIT_DEALER_SURVIVES
            : (isLowPlayerHp
                ? ROULETTE_DIALOGUE.PLAYER_LOW_HP_MOCK
                : ROULETTE_DIALOGUE.LIVE_HIT_PLAYER_SURVIVES),
          {
            minCooldownMs: 1400,
            autoClearMs: 4200,
          }
        );
      }

      await wait((isDeadlyToPlayer || isDeadlyToDealer) ? 300 : 1200);

      advanceChamber();
      if (await checkRoundOver()) return;
      
      passTurn(shooter);
    } else {
      playEmptyClick();
      vibrateGamepad('weak');

      if (updatedState.doubleDamageActive) {
        updateState({ doubleDamageActive: null });
      }

      if (!isClassic && shooter === 'player' && effectiveTarget === 'dealer') {
        maybeSpeak(
          0.62,
          'THE DEALER',
          ROULETTE_DIALOGUE.BLANK_PLAYER_AT_DEALER,
          {
            minCooldownMs: 1800,
            autoClearMs: 3800,
            patch: { retaliationActive: true },
          }
        );
      } else if (isClassic) {
        maybeSpeak(
          0.32,
          shooter === 'player' ? 'YOU' : 'THE DEALER',
          shooter === 'player'
            ? ROULETTE_DIALOGUE.BLANK_SELF_SURVIVED_PLAYER
            : ROULETTE_DIALOGUE.BLANK_SELF_SURVIVED_DEALER,
          {
            minCooldownMs: 2600,
            autoClearMs: 3400,
            patch: {
              bloodCurrency: shooter === 'player' ? updatedState.bloodCurrency + 10 : updatedState.bloodCurrency,
            },
          }
        );
      } else {
        maybeSpeak(
          0.32,
          shooter === 'player' ? 'YOU' : 'THE DEALER',
          shooter === 'player'
            ? ROULETTE_DIALOGUE.BLANK_SELF_SURVIVED_PLAYER
            : ROULETTE_DIALOGUE.BLANK_SELF_SURVIVED_DEALER,
          {
            minCooldownMs: 2600,
            autoClearMs: 3400,
            patch: {
              bloodCurrency: shooter === 'player' ? updatedState.bloodCurrency + 5 : updatedState.bloodCurrency,
            },
          }
        );
      }

      await wait(1150);
      
      advanceChamber();
      if (await checkRoundOver()) return;
      
      if (!isClassic && effectiveTarget === shooter) {
        maybeSpeak(
          0.26,
          'THE DEALER',
          shooter === 'player'
            ? ROULETTE_DIALOGUE.PLAYER_CONTINUE_SELF
            : ROULETTE_DIALOGUE.DEALER_CONTINUE_SELF,
          {
            minCooldownMs: 4200,
            autoClearMs: 3500,
            clearIfSkipped: false,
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

    updateState({
      gameState: 'ITEM_USE',
      activeItemType: requestedItem,
      activeItemUser: user,
    });
    playItemSound();
    
    const s = stateRef.current;
    const currentState = user === 'player' ? s.player : s.dealer;
    const item = currentState.items[itemIndex];
    if (!item) return;
    
    // remove item
    const newItems = [...currentState.items];
    newItems.splice(itemIndex, 1);
    
    if (user === 'player') {
      updateState({ player: { ...s.player, items: newItems } });
    } else {
       dealerItemsUsedThisTurnRef.current += 1;
       updateState({ dealer: { ...s.dealer, items: newItems } });
    }

    const itemIntroLines: Record<ItemType, { player: string; dealer: string }> = {
      MIRROR: {
        player: "Let's see what's sitting under the hammer.",
        dealer: "Watch close, idiot. Let me check what's hiding in here.",
      },
      PLIERS: {
        player: "Prying this round out by hand.",
        dealer: "Tossing this junk aside before it wastes my time.",
      },
      WHISKEY: {
        player: "Need a burn to dull the shaking.",
        dealer: "Top-shelf rotgut. Cheers to your funeral.",
      },
      TOURNIQUET: {
        player: "Cinched tight. Won't bleed out on this chair.",
        dealer: "Strapping down so I can keep beating you into the floor.",
      },
      PENTAGRAM: {
        player: "If I bleed, we trade what's left.",
        dealer: "Let's trade pulses, moron. Watch your gauge drop.",
      },
      CIGARETTE: {
        player: "Give me a drag. Keep my wrist steady.",
        dealer: "Nicotine keeps me sharp while you fall apart.",
      },
      SCALPEL: {
        player: "Shortening the barrel. No missing at this range.",
        dealer: "Taking off the front end. Twice the hole in your chest.",
      },
      DEFIBRILLATOR: {
        player: "Jolt the heart back into rhythm.",
        dealer: "A little copper juice. You didn't think I'd drop that easy, did you?",
      },
      MEDKIT: {
        player: "Patching this up. I'm walking out of here.",
        dealer: "Good as new. Now look at how bloody your side of the table is.",
      },
      SYRINGE: {
        player: "Adrenaline straight into the chest.",
        dealer: "Quick hit in the ribs—stay tuned, dead man.",
      },
      RAZORBLADE: {
        player: "Steel and blood. Let's turn the odds hot.",
        dealer: "A little crimson tax to spice up your next chamber.",
      },
    };

    const speakerLabel = user === 'player' ? 'YOU' : 'THE DEALER';
    const intro = itemIntroLines[item];
    const introChance = (item === 'RAZORBLADE' || item === 'PENTAGRAM') ? 0.42 : 0.18;
    maybeSpeak(
      introChance,
      speakerLabel,
      [user === 'player' ? intro.player : intro.dealer],
      {
        minCooldownMs: 4200,
        autoClearMs: 2600,
      }
    );
    
    await wait(1000);
    
    const s2 = stateRef.current;
    const chamber = s2.chambers[s2.currentChamberIndex];
    
    let waitTime = 2200;
    
    switch (item) {
      case 'MIRROR':
        if (s2.branch === 'CLASSIC') {
          let upcomingBlankIdx = -1;
          for (let off = 1; off < CYLINDER_SIZE; off++) {
            const idx = (s2.currentChamberIndex + off) % CYLINDER_SIZE;
            if (!s2.chambers[idx].isSpent && !s2.chambers[idx].isLive) {
              upcomingBlankIdx = idx;
              break;
            }
          }

          if (upcomingBlankIdx !== -1) {
            const mirroredChambers = [...s2.chambers];
            mirroredChambers[upcomingBlankIdx] = { ...mirroredChambers[upcomingBlankIdx], isLive: true };
            if (user === 'dealer') dealerKnownShellRef.current = chamber.isLive;
            updateState({ chambers: mirroredChambers });
            if (user === 'player') {
              speakLine(
                'YOU',
                chamber.isLive
                  ? "Live round under the hammer... glass just turned another chamber hot."
                  : "Current chamber's blank, and the glass turned an upcoming one live.",
                { autoClearMs: 5000 }
              );
            } else {
              maybeSpeak(0.55, 'THE DEALER', ["Glass shifted in my favor. Another blank down the wheel just turned live."], { minCooldownMs: 2500, autoClearMs: 3600, clearIfSkipped: false });
            }
          } else if (!chamber.isSpent && !chamber.isLive) {
            const mirroredChambers = [...s2.chambers];
            mirroredChambers[s2.currentChamberIndex] = { ...chamber, isLive: true };
            if (user === 'dealer') dealerKnownShellRef.current = true;
            updateState({ chambers: mirroredChambers });
            if (user === 'player') {
              speakLine('YOU', "Damn glass warped the last blank into a live round.", { autoClearMs: 5000 });
            } else {
              maybeSpeak(0.55, 'THE DEALER', ["Final blank just turned hot in the glass."], { minCooldownMs: 2500, autoClearMs: 3600, clearIfSkipped: false });
            }
          } else {
            if (user === 'dealer') dealerKnownShellRef.current = chamber.isLive;
            if (user === 'player') {
              speakLine('YOU', "Every round left in this cylinder is already live.", { autoClearMs: 5000 });
            } else {
              maybeSpeak(0.5, 'THE DEALER', ["All brass left inside. Just how I like it."], { minCooldownMs: 2500, autoClearMs: 3400, clearIfSkipped: false });
            }
          }
        } else if (user === 'player') {
            speakLine(
              'YOU',
              chamber.isLive
                ? "Crimson primer staring back. Next round is live."
                : "Empty air under the pin. This one's a blank.",
              { autoClearMs: 5000 }
            );
        } else {
            dealerKnownShellRef.current = chamber.isLive;
            maybeSpeak(0.55, 'THE DEALER', ["Interesting... now I know exactly what's waiting."], { minCooldownMs: 2500, autoClearMs: 3400, clearIfSkipped: false });
        }
        break;
      case 'PLIERS':
        const newChambers = [...s2.chambers];
        newChambers[s2.currentChamberIndex] = { ...chamber, isSpent: true, isEjected: true };
        updateState({ chambers: newChambers });
        advanceChamber();
        maybeSpeak(
          0.35,
          speakerLabel,
          [
            chamber.isLive
              ? (user === 'player' ? "Live copper hit the wood. That could've ended it." : "Live shell out on the table. Saves a mess.")
              : (user === 'player' ? "Just a dead blank ejected." : "Wasted brass. Empty blank.")
          ],
          { minCooldownMs: 3200, autoClearMs: 3200, clearIfSkipped: false }
        );
        
        if (user === 'player') {
             updateState({ player: { ...s2.player, health: Math.max(1, s2.player.health - 5) } });
        } else {
             updateState({ dealer: { ...s2.dealer, health: Math.max(1, s2.dealer.health - 5) } });
        }
        break;
      case 'WHISKEY':
        if (user === 'player') {
             updateState({ player: { ...s2.player, health: Math.min(s2.player.maxHealth, s2.player.health + 20) } });
        } else {
             updateState({ dealer: { ...s2.dealer, health: Math.min(s2.dealer.maxHealth, s2.dealer.health + 20) } });
        }
        maybeSpeak(0.24, speakerLabel, [user === 'player' ? "Burns going down, steadies the ribs." : "Takes the sting right out."], { minCooldownMs: 3600, autoClearMs: 2800, clearIfSkipped: false });
        break;
      case 'TOURNIQUET':
         if (user === 'player') {
             updateState({ player: { ...s2.player, maxHealth: s2.player.maxHealth + 1 } });
         } else {
             updateState({ dealer: { ...s2.dealer, maxHealth: s2.dealer.maxHealth + 1 } });
         }
         maybeSpeak(0.24, speakerLabel, [user === 'player' ? "Locked tight. Ready for the kick." : "Strapped and braced."], { minCooldownMs: 3600, autoClearMs: 2800, clearIfSkipped: false });
         break;
      case 'PENTAGRAM':
         updateState({ 
             player: { ...s2.player, health: s2.dealer.health },
             dealer: { ...s2.dealer, health: s2.player.health },
         });
         maybeSpeak(0.55, speakerLabel, [user === 'player' ? "What's yours is mine now. Check the gauge." : "Our blood just changed hands."], { minCooldownMs: 2400, autoClearMs: 3400, clearIfSkipped: false });
         break;
      case 'CIGARETTE':
         const reductionEnd = Date.now() + 20000;
         if (user === 'player') {
             updateState({ playerDamageReductionEnd: reductionEnd });
             maybeSpeak(0.26, 'YOU', ["Smoke hits deep. Nerves aren't shaking anymore."], { minCooldownMs: 3600, autoClearMs: 3200, clearIfSkipped: false });
         } else {
             updateState({ dealerDamageReductionEnd: reductionEnd });
             maybeSpeak(0.26, 'THE DEALER', ["Breathe it in. Won't flinch on the next shot."], { minCooldownMs: 3600, autoClearMs: 3200, clearIfSkipped: false });
         }
         waitTime = 3600;
         break;
      case 'SCALPEL':
         updateState({ doubleDamageActive: user });
         maybeSpeak(0.36, speakerLabel, [user === 'player' ? "Sawn flush. Next live round tears double." : "Shorter barrel. Nowhere for you to duck."], { minCooldownMs: 3200, autoClearMs: 3200, clearIfSkipped: false });
         waitTime = 3800;
         break;
      case 'DEFIBRILLATOR':
         if (user === 'player') {
             updateState({ player: { ...s2.player, health: Math.min(s2.player.maxHealth - 10, s2.player.health + 40), maxHealth: Math.max(10, s2.player.maxHealth - 10) } });
         } else {
             updateState({ dealer: { ...s2.dealer, health: Math.min(s2.dealer.maxHealth - 10, s2.dealer.health + 40), maxHealth: Math.max(10, s2.dealer.maxHealth - 10) } });
         }
         maybeSpeak(0.32, speakerLabel, [user === 'player' ? "Chest feels scorched, but I'm still awake." : "Burns like wire, keeps the pulse running."], { minCooldownMs: 3200, autoClearMs: 3000, clearIfSkipped: false });
         break;
      case 'MEDKIT':
         if (user === 'player') {
             updateState({ player: { ...s2.player, health: s2.player.maxHealth } });
         } else {
             updateState({ dealer: { ...s2.dealer, health: s2.dealer.maxHealth } });
         }
         maybeSpeak(0.34, speakerLabel, [user === 'player' ? "Wounds sealed. Back on even footing." : "Cleaned up. Ready to finish this."], { minCooldownMs: 3200, autoClearMs: 3400, clearIfSkipped: false });
         waitTime = 5650;
         break;
      case 'SYRINGE':
         if (user === 'player') {
             updateState({ player: { ...s2.player, health: Math.min(s2.player.maxHealth, s2.player.health + 50) } });
         } else {
             updateState({ dealer: { ...s2.dealer, health: Math.min(s2.dealer.maxHealth, s2.dealer.health + 50) } });
         }
         maybeSpeak(0.32, speakerLabel, [user === 'player' ? "Pulse hammering hard. Back in it." : "That woke the blood right back up."], { minCooldownMs: 3200, autoClearMs: 3000, clearIfSkipped: false });
         break;
      case 'RAZORBLADE':
         let newHealth = user === 'player' ? s2.player.health - 10 : s2.dealer.health - 10;
         newHealth = Math.max(1, newHealth);
         
         if (user === 'player') {
             updateState({
               player: { ...s2.player, health: newHealth },
               bloodLevel: 180,
             });
             maybeSpeak(0.45, 'YOU', ["Stings like hell... drip it straight onto the brass."], { minCooldownMs: 2600, autoClearMs: 3000, clearIfSkipped: false });
             vibrateGamepad('jolt', { duration: 400 });
         } else {
             updateState({ dealer: { ...s2.dealer, health: newHealth } });
             maybeSpeak(0.45, 'THE DEALER', ["Let's feed the iron a little red."], { minCooldownMs: 2600, autoClearMs: 3000, clearIfSkipped: false });
         }
         
         const bladeChambers = [...s2.chambers];
         const rChamber = bladeChambers[s2.currentChamberIndex];
         
         void wait(50).then(() => { playBloodSplatter(); if (user === 'player') vibrateGamepad('burst'); });
         void wait(150).then(() => { playEmptyClick(); if (user === 'player') vibrateGamepad('click'); });
         void wait(250).then(() => { playBloodSplatter(); if (user === 'player') vibrateGamepad('strong'); });
         
         await wait(1000);
         
         if (rChamber.isLive) {
             if (user === 'dealer') dealerKnownShellRef.current = true;
             updateState({ doubleDamageActive: user });
             maybeSpeak(0.55, speakerLabel, [user === 'player' ? "Already live—now it'll blow twice as hard." : "Already live. Double damage on this pull."], { minCooldownMs: 2400, autoClearMs: 3400, clearIfSkipped: false });
         } else {
             bladeChambers[s2.currentChamberIndex] = { ...rChamber, isLive: true };
             if (user === 'dealer') dealerKnownShellRef.current = true;
             updateState({ chambers: bladeChambers });
             maybeSpeak(0.55, speakerLabel, [user === 'player' ? "Blood sealed the primer. That blank's live now." : "That blank just turned live."], { minCooldownMs: 2400, autoClearMs: 3400, clearIfSkipped: false });
         }
         void wait(1500).then(() => updateState({ bloodLevel: 0 }));
         break;
    }
    
    await wait(waitTime);

    maybeSpeak(
      0.16,
      'THE DEALER',
      user === 'player' ? ROULETTE_DIALOGUE.ITEM_FINISH_TAUNT : ROULETTE_DIALOGUE.DEALER_TURN,
      {
        minCooldownMs: 4800,
        autoClearMs: 3200,
        clearIfSkipped: !(item === 'MIRROR' && user === 'player'),
        patch: {
          gameState: user === 'player' ? 'PLAYER_TURN' : 'DEALER_TURN',
          activeItemType: null,
          activeItemUser: null,
        },
      }
    );
  };

  // Spontaneous idle hesitation taunt if the player stares at the table too long
  useEffect(() => {
    if (isPaused || state.gameState !== 'PLAYER_TURN') return;
    const delayMs = 6800 + Math.random() * 4400;
    const timer = setTimeout(() => {
      if (isPausedRef.current || stateRef.current.gameState !== 'PLAYER_TURN') return;
      if (stateRef.current.message) return;
      maybeSpeak(
        0.55,
        'THE DEALER',
        ROULETTE_DIALOGUE.PLAYER_IDLE_TAUNT,
        {
          minCooldownMs: 5500,
          autoClearMs: 4200,
          clearIfSkipped: false,
        }
      );
    }, delayMs);
    return () => clearTimeout(timer);
  }, [state.gameState, state.turnSequence, isPaused, maybeSpeak]);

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

        maybeSpeak(
          0.24,
          'THE DEALER',
          ROULETTE_DIALOGUE.DEALER_THINKING,
          {
            minCooldownMs: 4600,
            autoClearMs: 2800,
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
        const decision = decideDealerMove({
          difficulty: latestRef.difficulty || 'NORMAL',
          branch: latestRef.branch || 'REVAMPED',
          dealer: latestRef.dealer,
          player: latestRef.player,
          liveCount: lCount,
          blankCount: bCount,
          knownCurrentShell: dealerKnownShellRef.current,
          doubleDamageActive: latestRef.doubleDamageActive,
          retaliationActive: latestRef.retaliationActive,
          dealerDamageReductionActive: Boolean(
            latestRef.dealerDamageReductionEnd && now < latestRef.dealerDamageReductionEnd
          ),
          playerDamageReductionActive: Boolean(
            latestRef.playerDamageReductionEnd && now < latestRef.playerDamageReductionEnd
          ),
          itemsUsedThisTurn: dealerItemsUsedThisTurnRef.current,
        });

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
      }
  };

  return {
    ...state,
    liveCount,
    blankCount,
    startGame,
    enterTableFromExploration,
    completeEscape,
    failEscape,
    returnToMenu,
    fireGun,
    useItem,
    buyItem
  };
};
