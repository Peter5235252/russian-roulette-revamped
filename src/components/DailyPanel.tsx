import React, { useEffect, useMemo, useState } from 'react';
import {
  DAILY_BRANCH,
  DAILY_DIFFICULTY,
  dailySeed,
  dailyStatus,
  formatCountdown,
  msUntilNextDaily,
  roundsSurvivedOf,
  shareText,
  utcDateKey,
} from '../progress/daily';
import { loadStats } from '../progress/stats';
import type { RunRecord } from '../progress/stats';
import { ControllerGlyph } from './ControllerGlyph';
import type { ControllerLayout, InputType } from '../controller';

interface DailyPanelProps {
  coreReady: boolean;
  hasSave: boolean;
  onBack: () => void;
  /** Starts the Daily Chamber (or a practice run on the same seed). */
  onPlay: (info: { key: string; seed: number }) => void;
  inputType: InputType;
  controllerLayout: ControllerLayout;
}

/** Today's official attempt, once it has been finished. */
function findOfficialRun(key: string): RunRecord | undefined {
  return loadStats().runs.find((run) => run.daily && run.dailyKey === key);
}

export const DailyPanel: React.FC<DailyPanelProps> = ({ coreReady, hasSave, onBack, onPlay, inputType, controllerLayout }) => {
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const key = utcDateKey(now);
  const status = dailyStatus(key);
  const run = useMemo(() => (status === 'finished' ? findOfficialRun(key) : undefined), [status, key]);
  const life = loadStats().lifetime.daily;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const share = run ? shareText({ key, won: run.won, rounds: run.rounds, shots: run.shots }) : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopied('ok');
    } catch {
      // Clipboard API unavailable (insecure context / denied): fall back to a hidden textarea.
      try {
        const area = document.createElement('textarea');
        area.value = share;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        setCopied(ok ? 'ok' : 'fail');
      } catch {
        setCopied('fail');
      }
    }
    setTimeout(() => setCopied('idle'), 2200);
  };

  const attempt = status === 'fresh' ? 'OFFICIAL ATTEMPT AVAILABLE' : status === 'in-progress' ? 'OFFICIAL ATTEMPT STARTED, NOT FINISHED' : 'OFFICIAL ATTEMPT RECORDED';
  const playLabel = status === 'fresh' ? 'PLAY DAILY CHAMBER' : 'PLAY PRACTICE RUN';

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 z-10 w-full" data-testid="daily-panel">
      <div className="w-full max-w-md flex flex-col gap-4 font-mono text-neutral-300">
        <div className="border-b border-[#26262b] pb-3">
          <h2 className="text-3xl sm:text-4xl font-sans font-bold text-red-700 tracking-tighter uppercase">DAILY CHAMBER</h2>
          <p className="text-[10px] tracking-[0.22em] text-neutral-500 uppercase mt-1">One chamber a day. Same seed for everyone.</p>
        </div>

        <div className="frosted-glass-ui px-4 py-3 flex flex-col gap-2 text-xs uppercase tracking-wider tabular-nums">
          <div className="flex justify-between border-b border-neutral-800 pb-2">
            <span className="text-neutral-500">Date (UTC)</span>
            <span className="text-neutral-100 font-bold" data-testid="daily-date">{key}</span>
          </div>
          <div className="flex justify-between border-b border-neutral-800 pb-2">
            <span className="text-neutral-500">Next chamber in</span>
            <span className="text-neutral-100 font-bold">{formatCountdown(msUntilNextDaily(now))}</span>
          </div>
          <div className="flex justify-between border-b border-neutral-800 pb-2">
            <span className="text-neutral-500">Rules</span>
            <span className="text-neutral-200 font-bold">{DAILY_BRANCH} · {DAILY_DIFFICULTY.replace('_', ' ')}</span>
          </div>
          <div className="flex justify-between border-b border-neutral-800 pb-2">
            <span className="text-neutral-500">Seed</span>
            <span className="text-neutral-200 font-bold">{dailySeed(key).toString(16).padStart(8, '0').toUpperCase()}</span>
          </div>
          <div className="flex justify-between border-b border-neutral-800 pb-2">
            <span className="text-neutral-500">Streak</span>
            <span className="text-neutral-200 font-bold">{life.currentStreak} (best {life.bestStreak})</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500">Status</span>
            <span className={`font-bold text-right ${status === 'finished' ? 'text-neutral-100' : 'text-amber-500'}`}>{attempt}</span>
          </div>
        </div>

        {run && (
          <div className="frosted-glass-ui px-4 py-3 flex flex-col gap-2" data-testid="daily-result">
            <div className="flex justify-between text-xs uppercase tracking-wider">
              <span className={run.won ? 'text-neutral-100 font-bold' : 'text-red-500 font-bold'}>{run.won ? 'ESCAPED' : 'DIED'}</span>
              <span className="text-neutral-400 tabular-nums">survived {roundsSurvivedOf({ won: run.won, rounds: run.rounds })} rounds</span>
            </div>
            <pre className="text-[11px] normal-case whitespace-pre-wrap break-words text-neutral-300 select-text" data-testid="daily-share-text">{share}</pre>
            <button
              type="button"
              onClick={copy}
              className="px-3 py-2 min-h-[40px] text-[11px] font-bold tracking-[0.2em] uppercase border border-[#2e2e34] bg-[#121215] hover:bg-[#18181c] text-neutral-200 cursor-pointer"
            >
              {copied === 'ok' ? 'COPIED' : copied === 'fail' ? 'COPY FAILED, SELECT THE TEXT' : 'COPY RESULT'}
            </button>
          </div>
        )}

        <p className="text-[10px] text-neutral-600 uppercase tracking-wider leading-relaxed">
          Your first run each UTC day counts. Later runs use the same cylinders and drops but are practice.
          {hasSave ? ' Starting a run replaces your saved match.' : ''}
        </p>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={!coreReady}
            onClick={() => onPlay({ key, seed: dailySeed(key) })}
            className="btn-rusty px-6 py-3 min-h-[48px] text-sm font-bold tracking-[0.25em] cursor-pointer flex items-center justify-center gap-3 disabled:cursor-wait"
          >
            {inputType === 'gamepad' && coreReady && <ControllerGlyph role="confirm" layout={controllerLayout} size="md" />}
            {coreReady ? playLabel : 'Loading rules engine…'}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="w-full py-2.5 text-xs font-mono uppercase tracking-[0.22em] text-neutral-400 hover:text-neutral-200 border border-[#26262b] bg-[#0d0d10] cursor-pointer"
          >
            BACK
          </button>
        </div>
      </div>
    </div>
  );
};
