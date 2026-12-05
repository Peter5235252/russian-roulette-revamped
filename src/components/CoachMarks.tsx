import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BLANK_GLYPH,
  LIVE_GLYPH,
  getLiveBlankPalette,
  getSubtitleDurationScale,
  getSubtitleFontSizePx,
  useAccessibility,
} from '../settings/accessibility';
import { nextTutorialStep, markSeen, tutorialCopy, TUTORIAL_ORDER } from '../progress/tutorial';
import type { TutorialContext, TutorialStepId } from '../progress/tutorial';
import { skipTutorialNow, updateTutorial, useTutorial } from '../progress/useTutorial';
import { getItemPrice } from '../gameData';
import type { InputType } from '../controller';

interface CoachMarksProps {
  gameState: string;
  branch: TutorialContext['branch'];
  difficulty: TutorialContext['difficulty'];
  playerItems: string[];
  bloodCurrency: number;
  paused: boolean;
  inputType: InputType;
}

const BASE_VISIBLE_MS = 13_000;

/**
 * Contextual tutorial cards for the first match. Display only: the card ignores the pointer (the game
 * uses pointer lock) and never takes keyboard or gamepad focus, so every control keeps working.
 * It fades by itself, when the player acts (shoots or uses an item), or when the tutorial is skipped.
 */
export const CoachMarks: React.FC<CoachMarksProps> = ({ gameState, branch, difficulty, playerItems, bloodCurrency, paused, inputType }) => {
  const tutorial = useTutorial();
  const a11y = useAccessibility();
  const palette = getLiveBlankPalette(a11y.colorblind);
  const [active, setActive] = useState<TutorialStepId | null>(null);
  const shownForMs = useRef(0);

  // Pick the next mark when none is showing.
  useEffect(() => {
    if (active) return;
    const next = nextTutorialStep(tutorial, {
      gameState, branch, difficulty, playerItems, bloodCurrency, paused,
      cheapestPrice: getItemPrice('MIRROR', difficulty),
    });
    if (next) { shownForMs.current = 0; setActive(next); }
  }, [active, tutorial, gameState, branch, difficulty, playerItems.length, bloodCurrency, paused]);

  // Retire the mark after a reading time (paused time does not count), or once the player has acted.
  useEffect(() => {
    if (!active) return;
    const retire = () => { updateTutorial((state) => markSeen(state, active)); setActive(null); };
    if (gameState !== 'PLAYER_TURN' && gameState !== 'LOADING') { retire(); return; }
    const duration = BASE_VISIBLE_MS * Math.max(0.65, getSubtitleDurationScale());
    const tick = setInterval(() => {
      if (paused) return;
      shownForMs.current += 250;
      if (shownForMs.current >= duration) retire();
    }, 250);
    return () => clearInterval(tick);
  }, [active, gameState, paused, a11y.subtitleSpeed]);

  // Skipping or finishing elsewhere (Settings) hides the card.
  useEffect(() => {
    if (active && (tutorial.skipped || tutorial.completed)) setActive(null);
  }, [active, tutorial.skipped, tutorial.completed]);

  const copy = active ? tutorialCopy(active, { branch, difficulty }) : null;
  const fontPx = getSubtitleFontSizePx();
  const stepNo = active ? TUTORIAL_ORDER.indexOf(active) + 1 : 0;
  const shopHint = inputType === 'gamepad' ? 'right stick' : inputType === 'touch' ? 'drag' : 'up arrow';

  const renderLine = (line: string, key: number) => {
    const parts = line.split(/(\{live\}|\{blank\})/g);
    return (
      <p key={key} className="leading-snug text-neutral-300">
        {parts.map((part, i) =>
          part === '{live}' ? <span key={i} style={{ color: palette.live }} className="font-bold">{LIVE_GLYPH}</span>
          : part === '{blank}' ? <span key={i} style={{ color: palette.blank }} className="font-bold">{BLANK_GLYPH}</span>
          : <React.Fragment key={i}>{part}</React.Fragment>,
        )}
      </p>
    );
  };

  return (
    <AnimatePresence>
      {active && copy && (
        <motion.div
          key={active}
          role="status"
          aria-live="polite"
          data-testid="coach-mark"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
          className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-[130] w-[min(520px,92vw)] pointer-events-none select-none frosted-glass-ui px-4 py-3 font-mono"
          style={{ fontSize: `${fontPx}px` }}
        >
          <div className="flex items-center justify-between gap-3 border-b border-neutral-800 pb-1.5 mb-2 text-[10px] tracking-[0.2em] uppercase">
            <span className="text-red-500 font-bold">TUTORIAL {stepNo}/{TUTORIAL_ORDER.length}</span>
            <span className="text-neutral-200 font-bold">{copy.title}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {copy.lines.map(renderLine)}
            {active === 'blood' && (
              <p className="leading-snug text-neutral-400">Shop: {shopHint} to look at the shelf.</p>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 mt-2 pt-1.5 border-t border-neutral-800 text-[10px] tracking-wider uppercase text-neutral-500">
            <span>Esc, Comfort &amp; Access: skip or replay</span>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={skipTutorialNow}
              className="pointer-events-auto cursor-pointer text-neutral-400 hover:text-neutral-100 underline underline-offset-2"
            >
              Skip
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
