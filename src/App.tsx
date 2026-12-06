import React, { useEffect, useState, useCallback, useRef, lazy, Suspense } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cylinder } from "./components/Cylinder";
import { ItemRack } from "./components/ItemRack";
import type { ShaderCompileProgress } from "./components/Arena3D";
import { SubtitleDisplay } from "./components/SubtitleDisplay";
import {
  useAccessibility,
  getLiveBlankPalette,
  getGoreScale,
  getShakeScale,
  LIVE_GLYPH,
  BLANK_GLYPH,
} from "./settings/accessibility";
import { CustomCursor } from "./components/CustomCursor";
import { useGameState } from "./hooks/useGameState";
import { playHeartbeat, setHeartbeatStatus, playTapSound, playUIHover, playUISliderTick, playUIClick, stopAmbientDrone, setGameAudioPaused } from "./audio";
import { CustomSelect, SelectOption } from "./components/CustomSelect";
import { ControllerGlyph } from "./components/ControllerGlyph";
import { Lock } from "lucide-react";
import { Difficulty, GameBranch } from "./types";
import { isRevampedCompleted } from "./gameData";
import { CoachMarks } from "./components/CoachMarks";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { loadSave, summarize, clearSave } from "./progress/save";
import type { SaveSummary } from "./progress/save";
import { claimDailyAttempt, DAILY_BRANCH, DAILY_DIFFICULTY } from "./progress/daily";
import { loadTutorial, saveTutorial, skipTutorial, TUTORIAL_KEY } from "./progress/tutorial";
import { replayTutorial } from "./progress/useTutorial";
import { GAME_CORE_API_VERSION, GAME_CORE_FINGERPRINT } from "./wasm/gameCore";
import {
  ControllerLayout,
  InputType,
  getControllerSettings,
  subscribeControllerSettings,
  pollGamepadAutoSwitch,
  readSemanticGamepad,
  vibrateGamepad,
} from "./controller";
import { isWebGPUSupported } from "./renderers/webgpuSupport";
import { RENDERER_NOTICE_EVENT } from "./renderers/sessionFallback";

// Heavy screens are split out of the entry chunk: the menu paints first and the
// 3D arena (three.js, club, audio synths) streams in while the player reads it.
const loadArena3D = () => import("./components/Arena3D");
const Arena3D = lazy(() => loadArena3D().then((m) => ({ default: m.Arena3D })));
const SettingsPanel = lazy(() => import("./components/SettingsPanel").then((m) => ({ default: m.SettingsPanel })));
const RecordsScreen = lazy(() => import("./components/RecordsScreen").then((m) => ({ default: m.RecordsScreen })));
const DailyPanel = lazy(() => import("./components/DailyPanel").then((m) => ({ default: m.DailyPanel })));

type StartRequest =
  | { kind: "new"; difficulty: Difficulty; branch: GameBranch; seed?: number; daily?: { key: string } }
  | { kind: "resume" };

export const getDifficultyConfig = (diff: Difficulty, branch: GameBranch = 'REVAMPED') => {
  const isClassic = branch === 'CLASSIC';
  switch (diff) {
    case 'NORMAL':
      return {
        label: 'NORMAL',
        textColor: 'text-neutral-200 font-bold',
        borderColor: 'border-[#323238] focus:border-neutral-500',
        bgColor: 'bg-[#121215] hover:bg-[#18181c]',
        glowShadow: '',
        badgeBg: 'bg-[#16161a] text-neutral-200 border-[#2e2e34]',
        desc: isClassic
          ? '100 HP · 3 Items · No Scalpel · 25 Self-Live DMG · Dealer 150 HP'
          : '85 HP · 3 Items · 70 Self-Live DMG · Full Chamber HUD · Dealer 120 HP',
        intensity: 'NORMAL',
      };
    case 'HARD':
      return {
        label: 'HARD',
        textColor: 'text-amber-500 font-bold',
        borderColor: 'border-amber-900/70 focus:border-amber-700',
        bgColor: 'bg-[#15120e] hover:bg-[#1c1711]',
        glowShadow: '',
        badgeBg: 'bg-[#1a140e] text-amber-500 border-amber-900/70',
        desc: isClassic
          ? '90 HP · 2 Items · No Scalpel · 20 Self-Live DMG · Dealer 160 HP'
          : '85 HP · 2 Items · 70 Self-Live DMG · Shot Count Only · Dealer 100 HP',
        intensity: 'HARD',
      };
    case 'VERY_HARD':
      return {
        label: 'VERY HARD',
        textColor: 'text-red-500 font-bold',
        borderColor: 'border-red-900/80 focus:border-red-700',
        bgColor: 'bg-[#160d0d] hover:bg-[#1f1010]',
        glowShadow: '',
        badgeBg: 'bg-[#1a0d0d] text-red-500 border-red-900/80',
        desc: isClassic
          ? '75 HP · 1 Item · No Scalpel · 15 Self-Live DMG · Dealer 160 HP'
          : '75 HP · 1 Item · 70 Self-Live DMG · No HUD · Dealer 90 HP',
        intensity: 'VERY HARD',
      };
    case 'NIGHTMARE':
      return {
        label: 'NIGHTMARE',
        textColor: 'text-red-400 font-bold',
        borderColor: 'border-red-800 focus:border-red-600',
        bgColor: 'bg-[#1d0a0c] hover:bg-[#280c0f]',
        glowShadow: '',
        badgeBg: 'bg-[#22090b] text-red-400 border-red-800',
        desc: isClassic
          ? '65 HP · 1 Item · No Scalpel · 12 Self-Live DMG · Dealer 170 HP'
          : '70 HP · 1 Item · No One-Shots · Deceptive HUD · Dealer 90 HP',
        intensity: 'NIGHTMARE',
      };
  }
};

export const getLowHealthThreshold = (diff: Difficulty, branch: GameBranch = 'REVAMPED'): number => {
  if (branch === 'CLASSIC') {
    switch (diff) {
      case 'NORMAL': return 25;
      case 'HARD': return 20;
      case 'VERY_HARD': return 15;
      case 'NIGHTMARE': return 15;
      default: return 25;
    }
  }
  switch (diff) {
    case 'NORMAL':
      return 35; // 35 or less is critical (under one standard shot of 35 damage)
    case 'HARD':
      return 25; // 25 or less is critical
    case 'VERY_HARD':
      return 20; // 20 or less is critical
    case 'NIGHTMARE':
      return 20; // 20 or less is critical (triggers dramatic low-HP heartbeat after surviving a live hit)
    default:
      return 30;
  }
};

export default function App() {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const {
    gameState,
    difficulty: gameDifficulty,
    branch: gameBranch,
    chambers,
    currentChamberIndex,
    player,
    dealer,
    dialogueSpeaker,
    message,
    subMessage,
    bloodLevel,
    retaliationActive,
    playerDamageReductionEnd,
    dealerDamageReductionEnd,
    bloodCurrency,
    doubleDamageActive,
    roundsSurvived,
    shooter,
    target,
    activeItemType,
    activeItemUser,
    buyItem,
    startGame,
    resumeMatch,
    enterTableFromExploration,
    completeEscape,
    failEscape,
    returnToMenu,
    fireGun,
    useItem,
    coreStatus,
    coreError,
    retryCore,
    playerHalveNextHit,
    dealerHalveNextHit,
    dialogue,
  } = useGameState(isSettingsOpen);
  const a11y = useAccessibility();
  const palette = getLiveBlankPalette(a11y.colorblind);
  const goreScale = getGoreScale();
  const shakeScale = getShakeScale();
  const goreOff = a11y.gore === "off" || goreScale <= 0;
  const coreReady = coreStatus === "ready";

  // Automated smoke tests (`?e2e`) cannot walk the 3D club to the table, so they
  // sit down through this hook. It is only registered when the URL asks for it.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("e2e")) return;
    type RendererHook = { loseDevice: () => void; info: () => Record<string, unknown> };
    const renderer = () => (window as unknown as { __rrE2ERenderer?: RendererHook }).__rrE2ERenderer;
    const hook = {
      enterTable: () => enterTableFromExploration(),
      /** Simulates a GPU device / GL context loss on the live renderer. */
      loseDevice: () => renderer()?.loseDevice(),
      rendererInfo: () => renderer()?.info() ?? null,
    };
    (window as unknown as { __rrE2E?: typeof hook }).__rrE2E = hook;
    return () => {
      delete (window as unknown as { __rrE2E?: typeof hook }).__rrE2E;
    };
  }, [enterTableFromExploration]);

  // Small non-blocking notice when the renderer was rebuilt or fell back after a GPU loss.
  const [rendererNotice, setRendererNotice] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onNotice = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      if (!message) return;
      setRendererNotice(message);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setRendererNotice(null), 7000);
    };
    window.addEventListener(RENDERER_NOTICE_EVENT, onNotice);
    return () => {
      window.removeEventListener(RENDERER_NOTICE_EVENT, onNotice);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const [showDeathScreen, setShowDeathScreen] = useState(false);
  const [selectedItemIndex, setSelectedItemIndex] = useState(0);
  const [isHigh, setIsHigh] = useState(false);
  const [revampedCompleted, setRevampedCompleted] = useState<boolean>(() => isRevampedCompleted());
  const [branch, setBranch] = useState<GameBranch>(() => {
    try {
      const saved = localStorage.getItem("russian_roulette_branch");
      if (saved === "CLASSIC" && isRevampedCompleted()) {
        return "CLASSIC";
      }
      return "REVAMPED";
    } catch {
      return "REVAMPED";
    }
  });
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      const saved = localStorage.getItem("russian_roulette_diff");
      if (saved && ["NORMAL", "HARD", "VERY_HARD", "NIGHTMARE"].includes(saved)) {
        return saved as Difficulty;
      }
      return "NORMAL";
    } catch {
      return "NORMAL";
    }
  });
  const [inputType, setInputType] = useState<InputType>(() => getControllerSettings().inputType || "kbm");
  const [controllerLayout, setControllerLayout] = useState<ControllerLayout>(() => getControllerSettings().controllerLayout || "xbox");
  const [graphicsBackend, setGraphicsBackend] = useState<'webgpu' | 'webgl'>(() => getControllerSettings().graphicsBackend || "webgpu");
  const [webGpuSupported, setWebGpuSupported] = useState<boolean>(true);
  const [arenaMounted, setArenaMounted] = useState(false);
  const [shadersCompiled, setShadersCompiled] = useState(false);
  const [shaderCompileState, setShaderCompileState] = useState<(ShaderCompileProgress & { active: boolean }) | null>(null);
  const pendingStartRef = useRef<StartRequest | null>(null);
  const [menuView, setMenuView] = useState<"main" | "records" | "daily">("main");
  const menuViewRef = useRef(menuView);
  menuViewRef.current = menuView;
  const [saveInfo, setSaveInfo] = useState<SaveSummary | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<StartRequest | null>(null);

  // Warm the lazy chunks once the menu has painted so Enter Club / Settings feel instant.
  useEffect(() => {
    const warm = () => {
      void loadArena3D();
      void import("./components/SettingsPanel");
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) {
      idle(warm, { timeout: 4000 });
      return;
    }
    const t = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(t);
  }, []);

  const refreshSave = useCallback(() => {
    const loaded = loadSave({ api: GAME_CORE_API_VERSION, fingerprint: GAME_CORE_FINGERPRINT });
    setSaveInfo(loaded.status === "ok" ? summarize(loaded.save) : null);
  }, []);

  // The menu offers CONTINUE whenever a compatible checkpoint exists; re-read it whenever the menu is shown.
  useEffect(() => {
    if (gameState === "MENU") refreshSave();
  }, [gameState, refreshSave]);

  // Players who already beat Revamped do not need the first-match tutorial.
  useEffect(() => {
    try {
      if (localStorage.getItem(TUTORIAL_KEY) === null && isRevampedCompleted()) saveTutorial(skipTutorial(loadTutorial()));
    } catch {}
  }, []);
  const showShaderScreen = Boolean(shaderCompileState?.active);
  const shaderCompileActiveRef = useRef(false);
  shaderCompileActiveRef.current = showShaderScreen;

  useEffect(() => {
    const syncUnlocked = () => {
      const unlocked = isRevampedCompleted();
      setRevampedCompleted(unlocked);
      if (!unlocked) {
        setBranch("REVAMPED");
      }
    };
    window.addEventListener("rr-revamped-completed", syncUnlocked);
    window.addEventListener("storage", syncUnlocked);
    return () => {
      window.removeEventListener("rr-revamped-completed", syncUnlocked);
      window.removeEventListener("storage", syncUnlocked);
    };
  }, []);

  const handleBranchChange = (val: GameBranch) => {
    if (val === "CLASSIC" && !isRevampedCompleted()) return;
    setBranch(val);
    try {
      localStorage.setItem("russian_roulette_branch", val);
    } catch {}
  };

  const handleDifficultyChange = (val: Difficulty) => {
    setDifficulty(val);
    try {
      localStorage.setItem("russian_roulette_diff", val);
    } catch {}
  };

  const diffConfig = getDifficultyConfig(difficulty, branch);

  /** Starts (or resumes) a match once the arena is ready. */
  const runStartRequest = (request: StartRequest) => {
    if (request.kind === "resume") {
      void resumeMatch().then((ok) => {
        if (!ok) refreshSave();
      });
      return;
    }
    // The first Daily Chamber run of a UTC day is the official one; later runs are practice on the same seed.
    const daily = request.daily ? { key: request.daily.key, official: claimDailyAttempt(request.daily.key) } : null;
    void startGame(request.difficulty, false, request.branch, false, request.seed, { daily });
  };

  /** Launches a match, compiling shaders first when this is the first start of the session. */
  const launchMatch = (request: StartRequest) => {
    if (!coreReady) return;
    setConfirmRequest(null);
    if (arenaMounted && shadersCompiled) {
      runStartRequest(request);
      return;
    }
    const initialBackend = (webGpuSupported && graphicsBackend !== "webgl") ? "WEBGPU · WGSL" : "WEBGL 2.0 · GLSL";
    pendingStartRef.current = request;
    setArenaMounted(true);
    setShaderCompileState({
      active: true,
      backend: initialBackend,
      stage: "INITIALIZING RENDER BACKEND",
      progress: 2,
      compiled: 0,
      total: 0,
      elapsedMs: 0,
    });
  };

  /** A new match replaces the saved one, so ask first when there is something to lose. */
  const requestNewMatch = (request: StartRequest) => {
    if (saveInfo) setConfirmRequest(request);
    else launchMatch(request);
  };

  const activeDifficulty = gameDifficulty || difficulty;
  const activeBranch = gameBranch || branch;
  const unspentChambers = chambers ? chambers.filter((c) => !c.isSpent) : [];
  const unspentTotal = unspentChambers.length;
  const activeLiveCount = unspentChambers.filter((c) => c.isLive).length;
  const activeBlankCount = unspentChambers.filter((c) => !c.isLive).length;

  // Liar's Chamber deceptive calculations for NIGHTMARE difficulty
  let nightmareLiveCount = 0;
  let nightmareBlankCount = 0;
  if (activeDifficulty === "NIGHTMARE" && unspentTotal > 0) {
    if (activeLiveCount === activeBlankCount) {
      nightmareLiveCount = Math.min(unspentTotal, activeLiveCount + 1);
    } else {
      nightmareLiveCount = activeBlankCount;
    }
    nightmareBlankCount = Math.max(0, unspentTotal - nightmareLiveCount);
  }

  // Detect whether the browser supports WebGPU
  useEffect(() => {
    isWebGPUSupported().then((res) => {
      setWebGpuSupported(res.supported);
    });
  }, []);

  useEffect(() => {
    setGameAudioPaused(isSettingsOpen);
  }, [isSettingsOpen]);

  useEffect(() => {
    const s = getControllerSettings();
    setInputType(s.inputType || "kbm");
    setControllerLayout(s.controllerLayout || "xbox");
    setGraphicsBackend(s.graphicsBackend || "webgpu");
    return subscribeControllerSettings((updated) => {
      setInputType(updated.inputType);
      setControllerLayout(updated.controllerLayout || "xbox");
      setGraphicsBackend(updated.graphicsBackend || "webgpu");
    });
  }, []);

  const isPlayerTurn = gameState === "PLAYER_TURN";
  const showControls = isPlayerTurn;

  useEffect(() => {
    if (selectedItemIndex >= player.items.length) {
      setSelectedItemIndex(Math.max(0, player.items.length - 1));
    }
  }, [player.items.length, selectedItemIndex]);

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      // Suppress UI click and tap sounds during revolver shooting sequences
      if (gameStateRef.current === "SHOOTING") {
        return;
      }
      const target = e.target as HTMLElement;
      const btn = target.closest("button") || target.closest("a") || target.closest(".clickable");
      if (btn) {
        if (btn.classList.contains('shoot-btn') || btn.classList.contains('shoot-action-btn')) {
          return;
        }
        if (btn.classList.contains('back-btn') || btn.closest('.back-btn')) {
          playUIClick('back');
        } else if (btn.getAttribute('role') === 'switch' || btn.getAttribute('role') === 'tab' || btn.getAttribute('role') === 'option' || btn.getAttribute('role') === 'combobox' || btn.getAttribute('aria-checked') != null) {
          playUIClick('toggle');
        } else {
          playTapSound();
        }
      }
    };
    
    const handleGlobalMouseOver = (e: MouseEvent) => {
      if (gameStateRef.current === "SHOOTING") {
        return;
      }
      const target = e.target as HTMLElement;
      const related = e.relatedTarget as HTMLElement;
      
      const targetBtn = target.closest("button") || target.closest("a") || target.closest('input[type="range"]') || target.closest(".clickable");
      const relatedBtn = related ? (related.closest("button") || related.closest("a") || related.closest('input[type="range"]') || related.closest(".clickable")) : null;
      
      if (targetBtn && targetBtn !== relatedBtn) {
        playUIHover(0.4);
      }
    };

    let lastSliderPlayTime = 0;
    const handleGlobalInput = (e: Event) => {
      if (gameStateRef.current === "SHOOTING") {
        return;
      }
      const target = e.target as HTMLInputElement;
      if (target.tagName.toLowerCase() === "input" && target.type === "range") {
        const now = performance.now();
        if (now - lastSliderPlayTime > 30) { // Rate limit slider tick sounds
          lastSliderPlayTime = now;
          const min = parseFloat(target.min) || 0;
          const max = parseFloat(target.max) || 100;
          const val = parseFloat(target.value) || 0;
          const normalized = (val - min) / (max - min);
          playUISliderTick(normalized);
        }
      }
    };

    window.addEventListener("click", handleGlobalClick, true);
    window.addEventListener("mouseover", handleGlobalMouseOver, true);
    window.addEventListener("input", handleGlobalInput, true);
    
    return () => {
      window.removeEventListener("click", handleGlobalClick, true);
      window.removeEventListener("mouseover", handleGlobalMouseOver, true);
      window.removeEventListener("input", handleGlobalInput, true);
    };
  }, []);

  useEffect(() => {
    const isCritical =
      player.health > 0 &&
      player.health <= getLowHealthThreshold(activeDifficulty, activeBranch) &&
      gameState !== "GAME_OVER";
    setHeartbeatStatus(isCritical);
  }, [player.health, gameState, activeDifficulty, activeBranch]);

  useEffect(() => {
    if (isSettingsOpen) return;
    const interval = setInterval(() => {
      setIsHigh(
        !!playerDamageReductionEnd && Date.now() < playerDamageReductionEnd,
      );
    }, 200);
    return () => clearInterval(interval);
  }, [playerDamageReductionEnd, isSettingsOpen]);

  useEffect(() => {
    if (gameState === "GAME_OVER" && player.health <= 0) {
      const timer = setTimeout(() => {
        setShowDeathScreen(true);
      }, 2800);
      return () => clearTimeout(timer);
    } else {
      setShowDeathScreen(false);
    }
  }, [gameState, player.health]);

  useEffect(() => {
    if (isSettingsOpen) {
      if ((player.health <= 0 && gameState !== "MENU") || gameState === "GAME_OVER" || gameState === "VICTORY") {
        setIsSettingsOpen(false);
      }
    }
  }, [player.health, gameState, isSettingsOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shaderCompileActiveRef.current) {
        return;
      }
      if (
        document.activeElement &&
        (document.activeElement.tagName === "INPUT" ||
          document.activeElement.tagName === "TEXTAREA" ||
          document.activeElement.tagName === "SELECT")
      ) {
        return;
      }

      if (e.key === "Tab" || e.key === "Escape") {
        e.preventDefault();
        if ((player.health <= 0 && gameState !== "MENU") || gameState === "GAME_OVER" || gameState === "VICTORY") return;
        setIsSettingsOpen((p) => !p);
        return;
      }

      if (isSettingsOpen) {
        return;
      }
      // A confirm box owns the keyboard (its own buttons handle Enter / Space natively).
      if (document.querySelector('[role="alertdialog"][aria-modal="true"]')) return;

      if (
        gameState === "MENU" ||
        gameState === "ROUND_OVER" ||
        gameState === "GAME_OVER" ||
        gameState === "VICTORY"
      ) {
        if (e.key === " " || e.code === "Space" || e.key === "Enter") {
          e.preventDefault();
          const buttons = Array.from(
            document.querySelectorAll(".btn-rusty"),
          ) as HTMLButtonElement[];
          const actionBtn = buttons.find((b) => !b.disabled);
          if (actionBtn) actionBtn.click();
          return;
        }

        if (gameState === "MENU" && menuViewRef.current === "main") {
          if (e.key === "ArrowUp" || e.code === "KeyW" || e.key === "ArrowDown" || e.code === "KeyS") {
            e.preventDefault();
            if (revampedCompleted) {
              handleBranchChange(branch === "CLASSIC" ? "REVAMPED" : "CLASSIC");
            }
          } else if (e.key === "ArrowLeft" || e.code === "KeyA") {
            e.preventDefault();
            const diffs: Difficulty[] = ["NORMAL", "HARD", "VERY_HARD", "NIGHTMARE"];
            const idx = diffs.indexOf(difficulty);
            handleDifficultyChange(diffs[(idx - 1 + diffs.length) % diffs.length]);
          } else if (e.key === "ArrowRight" || e.code === "KeyD") {
            e.preventDefault();
            const diffs: Difficulty[] = ["NORMAL", "HARD", "VERY_HARD", "NIGHTMARE"];
            const idx = diffs.indexOf(difficulty);
            handleDifficultyChange(diffs[(idx + 1) % diffs.length]);
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [gameState, isSettingsOpen, branch, difficulty, player.health]);

  useEffect(() => {
    let frameId = 0;
    let wasConfirmPressed = false;
    let wasStartPressed = false;
    let wasSelectPressed = false;
    let wasLeftPressed = false;
    let wasRightPressed = false;
    let wasUpPressed = false;
    let wasDownPressed = false;

    const uiGamepadLoop = () => {
      frameId = requestAnimationFrame(uiGamepadLoop);
      if (shaderCompileActiveRef.current) return;

      const gp = pollGamepadAutoSwitch();
      if (!gp) {
        wasConfirmPressed = false;
        wasStartPressed = false;
        wasSelectPressed = false;
        wasLeftPressed = false;
        wasRightPressed = false;
        wasUpPressed = false;
        wasDownPressed = false;
        return;
      }

      const s = getControllerSettings();
      const sem = readSemanticGamepad(gp, s.controllerLayout);

      if (sem.start && !wasStartPressed) {
        if ((player.health > 0 && gameState !== "GAME_OVER" && gameState !== "VICTORY") || gameState === "MENU") {
          setIsSettingsOpen((p) => !p);
          vibrateGamepad("click");
        }
      }

      const modal = document.querySelector('[role="alertdialog"][aria-modal="true"]');
      if (!isSettingsOpen && modal) {
        // Confirm presses the dialog's first (safe) button; nothing behind it reacts.
        if (sem.confirm && !wasConfirmPressed) {
          (modal.querySelector(".btn-rusty") as HTMLButtonElement | null)?.click();
          vibrateGamepad("click");
        }
      } else if (!isSettingsOpen) {
        if (sem.confirm && !wasConfirmPressed) {
          if (
            gameState === "MENU" ||
            gameState === "ROUND_OVER" ||
            gameState === "GAME_OVER" ||
            gameState === "VICTORY"
          ) {
            const buttons = Array.from(
              document.querySelectorAll(".btn-rusty"),
            ) as HTMLButtonElement[];
            const actionBtn = buttons.find((b) => !b.disabled);
            if (actionBtn) {
              actionBtn.click();
              vibrateGamepad("click");
            }
          }
        }

        if (gameState === "MENU" && menuViewRef.current === "main") {
          if (sem.select && !wasSelectPressed) {
            setIsSettingsOpen(true);
            vibrateGamepad("click");
          }
          if ((sem.anyUp && !wasUpPressed) || (sem.anyDown && !wasDownPressed)) {
            if (isRevampedCompleted()) {
              setBranch((prev) => {
                const next: GameBranch = prev === "CLASSIC" ? "REVAMPED" : "CLASSIC";
                try {
                  localStorage.setItem("russian_roulette_branch", next);
                } catch {}
                return next;
              });
              playUIHover(0.4);
              vibrateGamepad("click");
            }
          }
          if (sem.anyLeft && !wasLeftPressed) {
            setDifficulty((prev) => {
              const diffs: Difficulty[] = ["NORMAL", "HARD", "VERY_HARD", "NIGHTMARE"];
              const idx = diffs.indexOf(prev);
              const next = diffs[(idx - 1 + diffs.length) % diffs.length];
              try {
                localStorage.setItem("russian_roulette_diff", next);
              } catch {}
              return next;
            });
            playUIHover(0.4);
            vibrateGamepad("click");
          }
          if (sem.anyRight && !wasRightPressed) {
            setDifficulty((prev) => {
              const diffs: Difficulty[] = ["NORMAL", "HARD", "VERY_HARD", "NIGHTMARE"];
              const idx = diffs.indexOf(prev);
              const next = diffs[(idx + 1) % diffs.length];
              try {
                localStorage.setItem("russian_roulette_diff", next);
              } catch {}
              return next;
            });
            playUIHover(0.4);
            vibrateGamepad("click");
          }
        }
      }

      wasConfirmPressed = sem.confirm;
      wasStartPressed = sem.start;
      wasSelectPressed = sem.select;
      wasLeftPressed = sem.anyLeft;
      wasRightPressed = sem.anyRight;
      wasUpPressed = sem.anyUp;
      wasDownPressed = sem.anyDown;
    };

    frameId = requestAnimationFrame(uiGamepadLoop);
    return () => cancelAnimationFrame(frameId);
  }, [gameState, isSettingsOpen, player.health]);

  return (
    <div className={`min-h-screen w-full relative flex flex-col crt ${bloodLevel > 150 && shakeScale > 0 ? 'shake-intense' : ''}`}>
      <CustomCursor />
      {coreStatus === "error" && (
        <div
          role="alertdialog"
          aria-live="assertive"
          className="fixed inset-0 z-[400] bg-[#050507] flex flex-col items-center justify-center gap-6 p-6 text-center"
        >
          <h2 className="text-3xl sm:text-4xl font-black text-red-600 font-serif tracking-[0.18em] uppercase select-none">
            RULES ENGINE FAILED
          </h2>
          <p className="max-w-lg text-neutral-400 font-mono text-xs uppercase tracking-widest leading-relaxed break-words">
            {coreError || "The game core could not be loaded."}
          </p>
          <button
            type="button"
            onClick={() => retryCore()}
            className="btn-rusty px-10 py-3.5 min-h-[48px] text-sm font-bold tracking-[0.25em] uppercase cursor-pointer"
          >
            RETRY
          </button>
        </div>
      )}
      {/* Hit overlay: blood tint, or a neutral dark vignette when gore is Off */}
      {bloodLevel > 0 && !goreOff && (
        <div
          className={`absolute inset-0 pointer-events-none z-50 ${bloodLevel > 150 ? 'duration-75 scale-105' : 'duration-300'} transition-all`}
          style={{
            backgroundColor: bloodLevel > 150 ? "rgba(42, 0, 0, 0.95)" : "var(--color-blood)",
            opacity: Math.min(0.95, (bloodLevel > 150 ? 0.9 : Math.min(0.8, bloodLevel / 200)) * Math.min(1, goreScale)),
            mixBlendMode: "multiply"
          }}
        />
      )}
      {bloodLevel > 0 && goreOff && (
        <div
          className="absolute inset-0 pointer-events-none z-50 duration-300 transition-opacity"
          style={{
            background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 35%, rgba(0,0,0,0.88) 100%)",
            opacity: bloodLevel > 150 ? 0.95 : Math.min(0.7, bloodLevel / 160),
          }}
        />
      )}
      {/* Cigarette Smoke Haze Overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-40 transition-opacity duration-[1500ms]"
        style={{
          backgroundColor: "#3a3632",
          opacity: isHigh ? 0.35 : 0,
          mixBlendMode: "screen",
          filter: "blur(24px)",
        }}
      />
      {player.health > 0 &&
        player.health <= getLowHealthThreshold(activeDifficulty, activeBranch) &&
        gameState !== "GAME_OVER" && (
          <div className={`absolute inset-0 z-40 heartbeat-overlay ${goreOff ? "heartbeat-neutral " : ""}mix-blend-multiply pointer-events-none`} />
        )}
      <Suspense fallback={null}>
        <AnimatePresence>
          {isSettingsOpen && (
            <SettingsPanel difficulty={difficulty} onClose={() => setIsSettingsOpen(false)} />
          )}
        </AnimatePresence>
      </Suspense>

      {rendererNotice && (
        <div
          role="status"
          aria-live="polite"
          data-testid="renderer-notice"
          className="fixed bottom-3 left-3 z-[90] max-w-xs pointer-events-none border border-red-900/70 bg-black/80 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-neutral-300"
        >
          {rendererNotice}
        </div>
      )}

      {/* Persistently mounted 3D Arena World — compiled once per session so Menu/Death never recompile WGSL or GLSL shaders */}
      {arenaMounted && (
        <div
          data-gamestate={gameState}
          className={`fixed inset-0 w-full h-full z-0 overflow-hidden ${
            gameState === "MENU" && !showShaderScreen
              ? "invisible pointer-events-none"
              : "pointer-events-auto"
          }`}
          aria-hidden={gameState === "MENU" && !showShaderScreen}
        >
          <Suspense fallback={null}>
          <Arena3D
            gameState={gameState}
            chambers={chambers}
            currentChamberIndex={currentChamberIndex}
            player={player}
            dealer={dealer}
            message={message}
            subMessage={subMessage}
            bloodLevel={bloodLevel}
            doubleDamageActive={doubleDamageActive}
            retaliationActive={retaliationActive}
            selectedItemIndex={selectedItemIndex}
            bloodCurrency={bloodCurrency}
            showControls={showControls}
            isPaused={isSettingsOpen}
            useItem={useItem}
            fireGun={fireGun}
            buyItem={buyItem}
            playerDamageReductionEnd={playerDamageReductionEnd}
            dealerDamageReductionEnd={dealerDamageReductionEnd}
            difficulty={activeDifficulty}
            branch={activeBranch}
            shooter={shooter}
            target={target}
            activeItemType={activeItemType}
            activeItemUser={activeItemUser}
            enterTableFromExploration={enterTableFromExploration}
            dialogue={dialogue}
            onEscapeComplete={completeEscape}
            onEscapeFailed={failEscape}
            onShaderCompileProgress={(info) => {
              setShaderCompileState({ active: true, ...info });
            }}
            onShaderCompileComplete={() => {
              setShadersCompiled(true);
              setShaderCompileState(null);
              const pending = pendingStartRef.current;
              pendingStartRef.current = null;
              if (pending) runStartRequest(pending);
            }}
            onShaderCompileError={() => {
              setShadersCompiled(false);
              setArenaMounted(false);
              setShaderCompileState(null);
              pendingStartRef.current = null;
            }}
          />
          </Suspense>
        </div>
      )}

      {/* Minimalist Gritty Shader Pre-Compilation Screen (one-time per session) */}
      {showShaderScreen && shaderCompileState && (
        <div className="fixed inset-0 z-[300] bg-[#08080a] flex flex-col items-center justify-center p-6 select-none font-mono">
          <div className="w-full max-w-md border border-[#26262b] bg-[#0b0b0d] p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-[#26262b] pb-3">
              <span className="text-[11px] font-bold tracking-[0.22em] text-neutral-200 uppercase">
                SHADER COMPILATION
              </span>
              <span className="text-[10px] tracking-[0.16em] text-red-500 font-bold uppercase tabular-nums">
                {shaderCompileState.backend}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[10px] tracking-[0.15em] uppercase">
                <span className="text-neutral-400 truncate pr-3">
                  {shaderCompileState.stage}
                </span>
                <span className="text-neutral-200 font-bold tabular-nums shrink-0">
                  {shaderCompileState.progress}%
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#141418] border border-[#26262b] overflow-hidden">
                <div
                  className="h-full bg-[#7f1d1d] transition-[width] duration-150 ease-out"
                  style={{ width: `${shaderCompileState.progress}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] text-neutral-500 tracking-[0.14em] uppercase tabular-nums border-t border-[#1e1e23] pt-3">
              <span>
                {shaderCompileState.total > 0
                  ? `PIPELINES ${shaderCompileState.compiled}/${shaderCompileState.total}`
                  : "PREPARING PIPELINES"}
              </span>
              <span>
                {(shaderCompileState.elapsedMs / 1000).toFixed(2)}S
              </span>
            </div>
          </div>
        </div>
      )}

      {gameState === "MENU" && !showShaderScreen && menuView === "records" ? (
        <Suspense fallback={null}>
          <RecordsScreen onBack={() => setMenuView("main")} inputType={inputType} controllerLayout={controllerLayout} />
        </Suspense>
      ) : gameState === "MENU" && !showShaderScreen && menuView === "daily" ? (
        <Suspense fallback={null}>
        <DailyPanel
          coreReady={coreReady}
          hasSave={saveInfo !== null}
          onBack={() => setMenuView("main")}
          onPlay={({ key, seed }) => requestNewMatch({ kind: "new", difficulty: DAILY_DIFFICULTY, branch: DAILY_BRANCH, seed, daily: { key } })}
          inputType={inputType}
          controllerLayout={controllerLayout}
        />
        </Suspense>
      ) : gameState === "MENU" && !showShaderScreen ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 [@media(max-height:760px)]:p-4 z-10 text-center">
          <h1
            className="text-5xl sm:text-6xl [@media(max-height:760px)]:text-4xl [@media(max-height:760px)]:sm:text-4xl font-sans font-bold text-red-700 tracking-tighter mb-3 uppercase"
          >
            RUSSIAN <br /> ROULETTE
          </h1>
          <p className="text-neutral-500 font-mono tracking-[0.22em] uppercase mb-10 [@media(max-height:760px)]:mb-4 text-xs max-w-md leading-relaxed">
            THE DEAL WENT SOUTH. PROVE YOU&apos;RE WORTHY. WALK OUT WITH THE CASH.
          </p>

          <div className="flex flex-col items-center gap-4 [@media(max-height:760px)]:gap-2.5 mb-8 [@media(max-height:760px)]:mb-4 max-w-md w-full mx-auto px-2">
            {/* Minimalist Branch Selector: Classic vs Revamped */}
            <div className="flex items-center justify-center gap-2">
              {inputType === "gamepad" && (
                <ControllerGlyph role="dpad_ud" layout={controllerLayout} size="xs" />
              )}
              <div
                role="tablist"
                aria-label="Difficulty branch"
                className="inline-flex items-center border-b border-[#26262b]"
              >
                <button
                  type="button"
                  role="tab"
                  disabled={!revampedCompleted}
                  aria-disabled={!revampedCompleted}
                  aria-selected={branch === "CLASSIC"}
                  title={!revampedCompleted ? "Complete a playthrough of REVAMPED to unlock Classic" : undefined}
                  onClick={() => handleBranchChange("CLASSIC")}
                  className={`px-4 py-2 font-mono text-[11px] uppercase tracking-[0.22em] font-bold whitespace-nowrap transition-colors border-b-2 -mb-[1px] inline-flex items-center gap-1.5 ${
                    !revampedCompleted
                      ? "text-neutral-600 border-transparent opacity-50 cursor-not-allowed"
                      : branch === "CLASSIC"
                      ? "text-neutral-100 border-red-700 cursor-pointer"
                      : "text-neutral-500 border-transparent hover:text-neutral-300 cursor-pointer"
                  }`}
                >
                  {!revampedCompleted && <Lock className="w-3 h-3 text-neutral-500 shrink-0" />}
                  <span>CLASSIC</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={branch === "REVAMPED"}
                  onClick={() => handleBranchChange("REVAMPED")}
                  className={`px-4 py-2 font-mono text-[11px] uppercase tracking-[0.22em] font-bold whitespace-nowrap transition-colors cursor-pointer border-b-2 -mb-[1px] ${
                    branch === "REVAMPED"
                      ? "text-neutral-100 border-red-700"
                      : "text-neutral-500 border-transparent hover:text-neutral-300"
                  }`}
                >
                  REVAMPED
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {inputType === "gamepad" && (
                <ControllerGlyph role="dpad_lr" layout={controllerLayout} size="xs" />
              )}
              <div className="w-[220px]">
                <CustomSelect<Difficulty>
                  options={[
                    { value: "NORMAL", label: "Normal", colorClass: "text-neutral-200 font-bold" },
                    { value: "HARD", label: "Hard", colorClass: "text-amber-500 font-bold" },
                    { value: "VERY_HARD", label: "Very Hard", colorClass: "text-red-500 font-bold" },
                    { value: "NIGHTMARE", label: "Nightmare", colorClass: "text-red-400 font-bold" }
                  ]}
                  value={difficulty}
                  onChange={(val) => handleDifficultyChange(val)}
                  showIndustrialScrollbar={false}
                  buttonClassName={`min-w-[200px] uppercase font-mono tracking-widest ${diffConfig.borderColor} ${diffConfig.bgColor}`}
                />
              </div>
            </div>

            <div className="w-full max-w-sm px-3.5 py-2 border border-[#26262b] bg-[#0e0e11] font-mono text-[11px] text-neutral-400 text-center">
              {diffConfig.desc}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 font-mono text-xs uppercase tracking-[0.2em]">
              <button
                type="button"
                onClick={() => setMenuView("daily")}
                className="text-amber-500/90 hover:text-amber-300 transition-colors py-2 px-3 cursor-pointer min-h-[40px]"
              >
                DAILY CHAMBER
              </button>
              <button
                type="button"
                onClick={() => setMenuView("records")}
                className="text-neutral-400 hover:text-neutral-200 transition-colors py-2 px-3 cursor-pointer min-h-[40px]"
              >
                RECORDS
              </button>
              <button
                type="button"
                disabled={!coreReady}
                onClick={() => {
                  replayTutorial();
                  requestNewMatch({ kind: "new", difficulty: "NORMAL", branch: "REVAMPED" });
                }}
                className="text-neutral-400 hover:text-neutral-200 transition-colors py-2 px-3 cursor-pointer min-h-[40px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                TUTORIAL
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="text-neutral-400 hover:text-neutral-200 transition-colors py-2 px-3 flex items-center gap-2 cursor-pointer min-h-[40px]"
              >
                {inputType === "gamepad" && (
                  <ControllerGlyph role="start" layout={controllerLayout} size="xs" />
                )}
                <span>SETTINGS</span>
              </button>
            </div>
          </div>

          {saveInfo && (
            <div className="flex flex-col items-center gap-1.5 mb-3 [@media(max-height:760px)]:mb-2 w-full max-w-sm">
              <button
                type="button"
                disabled={!coreReady}
                aria-busy={coreStatus === "loading"}
                onClick={() => launchMatch({ kind: "resume" })}
                className="btn-rusty w-full px-10 py-3.5 min-h-[48px] text-base font-bold tracking-[0.25em] flex items-center justify-center gap-3 cursor-pointer disabled:cursor-wait"
              >
                {inputType === "gamepad" && coreReady && (
                  <ControllerGlyph role="confirm" layout={controllerLayout} size="lg" />
                )}
                CONTINUE
              </button>
              <span data-testid="save-summary" className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500 tabular-nums">
                {saveInfo.daily ? "DAILY · " : ""}{saveInfo.branch} · {saveInfo.difficulty.replace("_", " ")} · YOU {saveInfo.playerHealth}/{saveInfo.playerMaxHealth} · DEALER {saveInfo.dealerHealth}/{saveInfo.dealerMaxHealth} · CYL {saveInfo.round}
              </span>
              <button
                type="button"
                onClick={() => { clearSave(); refreshSave(); }}
                className="font-mono text-[10px] uppercase tracking-[0.18em] text-neutral-600 hover:text-red-400 cursor-pointer"
              >
                DISCARD SAVE
              </button>
            </div>
          )}

          <button
            disabled={!coreReady}
            aria-busy={coreStatus === "loading"}
            onClick={() => {
              if (!coreReady) return;
              requestNewMatch({ kind: "new", difficulty, branch });
            }}
            className={`${saveInfo ? "px-8 py-2.5 text-sm" : "px-10 py-3.5 text-base"} btn-rusty min-h-[48px] font-bold tracking-[0.25em] flex items-center justify-center gap-3 cursor-pointer disabled:cursor-wait`}
          >
            {inputType === "gamepad" && coreReady && !saveInfo && (
              <ControllerGlyph role="confirm" layout={controllerLayout} size="lg" />
            )}
            {coreReady ? (saveInfo ? "NEW GAME" : "ENTER CLUB") : "Loading rules engine…"}
          </button>
        </div>
      ) : (
        // --- 3D MODE IMMERSIVE FULL-SCREEN HUD ---
        <>
          {/* Immersive high-contrast floating overlay HUD */}
          {!showShaderScreen && (
            <div className="fixed inset-0 flex flex-col justify-between p-4 sm:p-8 z-10 pointer-events-none select-none">
                  {((player.health > 0 && gameState !== "GAME_OVER" && gameState !== "VICTORY") || gameState === "MENU") && (
              <button
                 onClick={() => {
                   if ((player.health > 0 && gameState !== "GAME_OVER" && gameState !== "VICTORY") || gameState === "MENU") {
                     setIsSettingsOpen(true);
                   }
                 }}
                 className="pointer-events-auto absolute top-3 left-3 sm:top-4 sm:left-4 z-50 text-neutral-400 font-mono text-[11px] uppercase tracking-widest hover:text-neutral-100 transition-colors py-2 px-3 sm:py-1.5 frosted-glass-ui inline-flex items-center gap-2 w-auto cursor-pointer min-h-[40px] sm:min-h-0"
              >

                 {inputType === "gamepad" && (
                   <ControllerGlyph role="start" layout={controllerLayout} size="xs" />
                 )}
                 <span>SETTINGS</span>
              </button>
            )}

            {/* Difficulty-Scaled Cylinder Load Overlay HUD */}
            {gameState !== "MENU" && gameState !== "EXPLORING" && gameState !== "ESCAPING" && gameState !== "VICTORY" && unspentTotal > 0 && (
              <>
                {/* 1. NORMAL MODE: Full Physical Shell Count */}
                {activeDifficulty === "NORMAL" && (
                  <div className="pointer-events-auto absolute bottom-20 left-3 sm:bottom-8 sm:left-8 z-40 flex flex-col gap-1 frosted-glass-ui px-2.5 py-1.5 sm:px-3 sm:py-2 select-none font-mono text-[10px] min-w-[130px] sm:min-w-[160px] tabular-nums">
                    <div className="flex items-center justify-between gap-3 text-neutral-500 uppercase tracking-widest text-[9px] border-b border-neutral-800 pb-1">
                      <span>CYLINDER</span>
                      <span>{unspentTotal}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px]" style={{ color: palette.live }}>{LIVE_GLYPH} LIVE</span>
                        <span className="font-bold text-xs" style={{ color: palette.live }}>
                          {activeLiveCount}
                        </span>
                      </div>

                      <span className="text-neutral-800">·</span>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px]" style={{ color: palette.blank }}>{BLANK_GLYPH} BLANK</span>
                        <span className="font-bold text-xs" style={{ color: palette.blank }}>
                          {activeBlankCount}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. HARD MODE: "The Blind Chamber" (Remaining Shots Only) */}
                {activeDifficulty === "HARD" && (
                  <div className="pointer-events-auto absolute bottom-20 left-3 sm:bottom-8 sm:left-8 z-40 flex flex-col gap-1 frosted-glass-ui px-2.5 py-1.5 sm:px-3 sm:py-2 select-none font-mono text-[10px] min-w-[130px] sm:min-w-[150px] tabular-nums">
                    <div className="flex items-center justify-between gap-3 text-neutral-500 uppercase tracking-widest text-[9px] border-b border-neutral-800 pb-1">
                      <span>CYLINDER</span>
                      <span className="text-amber-500/80 text-[9px]">BLIND</span>
                    </div>

                    <div className="pt-0.5 text-neutral-200 font-bold text-xs tracking-wider uppercase">
                      {unspentTotal} REMAINING
                    </div>
                  </div>
                )}

                {/* 3. VERY_HARD MODE: "Total Blackout" -> No box rendered */}

                {/* 4. NIGHTMARE MODE: "Liar's Chamber" (Deceptive Lies in Normal GUI Design) */}
                {activeDifficulty === "NIGHTMARE" && (
                  <div className="pointer-events-auto absolute bottom-20 left-3 sm:bottom-8 sm:left-8 z-40 flex flex-col gap-1 frosted-glass-ui px-2.5 py-1.5 sm:px-3 sm:py-2 select-none font-mono text-[10px] min-w-[130px] sm:min-w-[160px] tabular-nums">
                    <div className="flex items-center justify-between gap-3 text-neutral-500 uppercase tracking-widest text-[9px] border-b border-neutral-800 pb-1">
                      <span>CYLINDER</span>
                      <span>{unspentTotal}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px]" style={{ color: palette.live }}>{LIVE_GLYPH} LIVE</span>
                        <span className="font-bold text-xs" style={{ color: palette.live }}>
                          {nightmareLiveCount}
                        </span>
                      </div>

                      <span className="text-neutral-800">·</span>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px]" style={{ color: palette.blank }}>{BLANK_GLYPH} BLANK</span>
                        <span className="font-bold text-xs" style={{ color: palette.blank }}>
                          {nightmareBlankCount}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {isPlayerTurn && inputType === "gamepad" && (
              <div className="hidden sm:flex absolute top-4 left-1/2 -translate-x-1/2 items-center justify-center gap-2.5 text-[10px] uppercase font-mono text-neutral-300 frosted-glass-ui px-4 py-1.5 whitespace-nowrap">
                <span className="flex items-center gap-1.5">
                  <ControllerGlyph role="cancel" layout={controllerLayout} size="sm" />
                  <span>TOGGLE</span>
                </span>
                <span className="text-neutral-700">·</span>
                <span className="flex items-center gap-1.5">
                  <ControllerGlyph role="dpad" layout={controllerLayout} size="xs" />
                  <span>CYCLE</span>
                </span>
                <span className="text-neutral-700">·</span>
                <span className="flex items-center gap-1.5">
                  <ControllerGlyph role="confirm" layout={controllerLayout} size="sm" />
                  <span>USE/BUY</span>
                </span>
                <span className="text-neutral-700">·</span>
                <span className="flex items-center gap-1.5">
                  <ControllerGlyph role="lt" layout={controllerLayout} size="xs" />
                  <span className="text-neutral-200 font-bold">SELF</span>
                </span>
                {activeBranch !== "CLASSIC" && (
                  <>
                    <span className="text-neutral-700">·</span>
                    <span className="flex items-center gap-1.5">
                      <ControllerGlyph role="rt" layout={controllerLayout} size="xs" />
                      <span className="text-red-500 font-bold">DEALER</span>
                    </span>
                  </>
                )}
                <span className="text-neutral-700">·</span>
                <span className="flex items-center gap-1.5">
                  <ControllerGlyph role="rstick" layout={controllerLayout} size="xs" />
                  <span>LOOK</span>
                </span>
              </div>
            )}

            {/* Top Row: Dealer Hand info */}
            {gameState !== "EXPLORING" && gameState !== "ESCAPING" && gameState !== "VICTORY" && (
              <div className="flex justify-between items-start w-full mt-1 sm:mt-0">
                <div className="flex items-center gap-3 pointer-events-auto">
                </div>
                <div className="text-[10px] font-mono text-neutral-400 frosted-glass-ui px-2.5 py-1 select-none tabular-nums flex items-center gap-2">
                  {dealerHalveNextHit && (
                    <span title="Next live hit halved" aria-label="Dealer: next live hit halved" className="cursor-help pointer-events-auto">🩸 ½</span>
                  )}
                  <span>DEALER {dealer.items.length}/8</span>
                </div>
              </div>
            )}

            {/* Bottom Section */}
            {gameState !== "EXPLORING" && gameState !== "ESCAPING" && gameState !== "VICTORY" && (
              <div className="flex flex-col gap-3 w-full mt-auto">
                <div className="flex justify-between items-end w-full">
                  <div className="pointer-events-auto">
                  </div>

                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-mono text-neutral-400 uppercase frosted-glass-ui px-2.5 py-1 tracking-wider tabular-nums mb-14 sm:mb-0 flex items-center gap-2">
                      {playerHalveNextHit && (
                        <span title="Next live hit halved" aria-label="You: next live hit halved" className="cursor-help pointer-events-auto">🩸 ½</span>
                      )}
                      <span>ITEMS {player.items.length}/8</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            <CoachMarks
              gameState={gameState}
              branch={activeBranch}
              difficulty={activeDifficulty}
              playerItems={player.items}
              bloodCurrency={bloodCurrency}
              paused={isSettingsOpen}
              inputType={inputType}
            />

            {/* Spoken Character Dialogue Subtitles during Russian Roulette */}
            {gameState !== "EXPLORING" &&
              gameState !== "ESCAPING" &&
              gameState !== "VICTORY" &&
              gameState !== "SHOOTING" &&
              !(gameState === "GAME_OVER" && player.health <= 0) &&
              Boolean(message) && (
                <SubtitleDisplay
                  speaker={dialogueSpeaker || "THE DEALER"}
                  text={message}
                  subText={subMessage}
                  bottomClassName="bottom-32 sm:bottom-20"
                />
              )}
          </div>
        )}
        </>
      )}

      {confirmRequest && (
        <ConfirmDialog
          title="Start over?"
          body={
            saveInfo
              ? `You have a saved match (${saveInfo.branch} ${saveInfo.difficulty.replace("_", " ")}, cylinder ${saveInfo.round}). Starting a new one discards it.`
              : "Starting a new match discards your saved match."
          }
          confirmLabel="DISCARD & START"
          cancelLabel="KEEP SAVE"
          onCancel={() => setConfirmRequest(null)}
          onConfirm={() => launchMatch(confirmRequest)}
        />
      )}

      {/* Cinematic overlay for 3D Mode during falling animation */}
      {gameState === "GAME_OVER" && player.health <= 0 && !showDeathScreen && (
        <motion.div
          className="fixed inset-0 bg-black pointer-events-none z-[150]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 2.2, delay: 0.3, ease: "easeIn" }}
        />
      )}

      {/* PLAYER DEATH SCREEN */}
      {gameState === "GAME_OVER" && player.health <= 0 && showDeathScreen && (
        <div className="fixed inset-0 bg-[#070709] flex flex-col items-center justify-center z-[200] p-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="flex flex-col items-center gap-6 z-10 w-full max-w-sm"
          >
            <h2 className="text-7xl sm:text-8xl font-black text-red-700 font-serif tracking-[0.2em] uppercase select-none text-center">
              DEAD
            </h2>

            <div className="w-full font-mono text-xs text-neutral-300 tracking-wider uppercase flex flex-col gap-2 frosted-glass-ui px-5 py-4 tabular-nums">
              <div className="flex justify-between border-b border-neutral-800 pb-2">
                <span className="text-neutral-500">Rounds Survived</span>
                <span className="text-neutral-200 font-bold">{roundsSurvived}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-800 pb-2">
                <span className="text-neutral-500">Blood Splattered</span>
                <span className="text-red-500 font-bold">{bloodLevel}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Lost Blood</span>
                <span className="text-neutral-200 font-bold">{bloodCurrency}</span>
              </div>
            </div>

            <div className="flex flex-col gap-3 w-full">
              <button
                onClick={() => startGame(activeDifficulty, false, activeBranch, true)}
                className="btn-rusty w-full py-3.5 min-h-[48px] text-sm font-bold tracking-[0.25em] uppercase cursor-pointer flex items-center justify-center gap-3"
              >
                {inputType === "gamepad" && (
                  <ControllerGlyph role="confirm" layout={controllerLayout} size="md" />
                )}
                TRY AGAIN
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAmbientDrone();
                  returnToMenu();
                }}
                className="w-full py-2.5 text-xs font-mono uppercase tracking-[0.22em] text-neutral-400 hover:text-neutral-200 border border-[#26262b] bg-[#0d0d10] cursor-pointer"
              >
                MAIN MENU
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* GROUNDED POST-GETAWAY END SCREEN */}
      {gameState === "VICTORY" && (
        <div className="fixed inset-0 bg-[#050507] flex flex-col items-center justify-center z-[200] p-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="flex flex-col items-center gap-6 z-10 w-full max-w-sm"
          >
            <div className="text-center space-y-2">
              <h2 className="text-4xl sm:text-5xl font-black text-neutral-100 font-serif tracking-[0.18em] uppercase select-none">
                GONE IN THE DARK
              </h2>
              <p className="text-neutral-500 font-mono text-[11px] uppercase tracking-widest leading-relaxed">
                Sixty grand on the passenger seat. No tail in the rearview.
              </p>
            </div>

            <div className="w-full font-mono text-xs text-neutral-300 tracking-wider uppercase flex flex-col gap-2 frosted-glass-ui px-5 py-4 tabular-nums">
              <div className="flex justify-between border-b border-neutral-800 pb-2">
                <span className="text-neutral-500">Cash Secured</span>
                <span className="text-neutral-100 font-bold">$60,000</span>
              </div>
              <div className="flex justify-between border-b border-neutral-800 pb-2">
                <span className="text-neutral-500">Rounds Cleared</span>
                <span className="text-neutral-200 font-bold">{roundsSurvived}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Blood Retained</span>
                <span className="text-red-500 font-bold">{bloodCurrency}</span>
              </div>
            </div>

            <div className="flex flex-col gap-3 w-full">
              <button
                onClick={() => startGame(activeDifficulty, false, activeBranch, false)}
                className="btn-rusty w-full py-3.5 min-h-[48px] text-sm font-bold tracking-[0.25em] uppercase cursor-pointer flex items-center justify-center gap-3"
              >
                {inputType === "gamepad" && (
                  <ControllerGlyph role="confirm" layout={controllerLayout} size="md" />
                )}
                NEW RUN
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAmbientDrone();
                  returnToMenu();
                }}
                className="w-full py-2.5 text-xs font-mono uppercase tracking-[0.22em] text-neutral-400 hover:text-neutral-200 border border-[#26262b] bg-[#0d0d10] cursor-pointer"
              >
                MAIN MENU
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
