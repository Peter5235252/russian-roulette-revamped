import { useCallback, useEffect, useState } from 'react';
import { loadTutorial, resetTutorial, saveTutorial, skipTutorial, TUTORIAL_KEY } from './tutorial';
import type { TutorialState } from './tutorial';

const CHANGED = 'rr-tutorial-changed';

/** Applies `change` to the stored tutorial state and notifies every `useTutorial` consumer. */
export function updateTutorial(change: (state: TutorialState) => TutorialState): TutorialState {
  const next = change(loadTutorial());
  saveTutorial(next);
  try { window.dispatchEvent(new CustomEvent(CHANGED)); } catch { /* not in a browser */ }
  return next;
}

export const replayTutorial = () => updateTutorial(() => resetTutorial());
export const skipTutorialNow = () => updateTutorial((state) => skipTutorial(state));

export function useTutorial(): TutorialState {
  const [state, setState] = useState<TutorialState>(() => loadTutorial());
  const refresh = useCallback(() => setState(loadTutorial()), []);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === TUTORIAL_KEY || event.key === null) refresh(); };
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);
  return state;
}
