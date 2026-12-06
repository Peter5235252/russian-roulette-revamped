import React, { useEffect, useState } from 'react';
import { ITEM_METADATA } from '../gameData';
import { ConfirmDialog } from './ConfirmDialog';
import {
  BRANCHES,
  DIFFICULTIES,
  clearStats,
  favouriteItem,
  loadStats,
  winRate,
} from '../progress/stats';
import type { RunRecord, StatsFile } from '../progress/stats';
import { ControllerGlyph } from './ControllerGlyph';
import type { ControllerLayout, InputType } from '../controller';

const DIFF_LABEL: Record<string, string> = { NORMAL: 'NORMAL', HARD: 'HARD', VERY_HARD: 'VERY HARD', NIGHTMARE: 'NIGHTMARE' };

export const formatDuration = (ms: number): string => {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
};

const pct = (rate: number | null): string => (rate === null ? '-' : `${Math.round(rate * 100)}%`);

const Stat: React.FC<{ label: string; value: React.ReactNode; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="flex flex-col gap-0.5 border border-[#26262b] bg-[#0e0e11] px-3 py-2 min-w-0">
    <span className="text-[9px] tracking-[0.2em] text-neutral-500 uppercase">{label}</span>
    <span className={`text-sm font-bold tabular-nums truncate ${accent ? 'text-red-500' : 'text-neutral-100'}`}>{value}</span>
  </div>
);

interface RecordsScreenProps {
  onBack: () => void;
  inputType: InputType;
  controllerLayout: ControllerLayout;
}

export const RecordsScreen: React.FC<RecordsScreenProps> = ({ onBack, inputType, controllerLayout }) => {
  const [stats, setStats] = useState<StatsFile>(() => loadStats());
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const refresh = () => setStats(loadStats());
    window.addEventListener('rr-stats-updated', refresh);
    return () => window.removeEventListener('rr-stats-updated', refresh);
  }, []);

  const life = stats.lifetime;
  const fav = favouriteItem(life);
  const hasData = life.matches > 0;

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 z-10 w-full" data-testid="records-screen">
      <div className="w-full max-w-3xl flex flex-col gap-4 font-mono text-neutral-300 max-h-[calc(100vh-2rem)]">
        <div className="flex items-end justify-between border-b border-[#26262b] pb-3">
          <div>
            <h2 className="text-3xl sm:text-4xl font-sans font-bold text-red-700 tracking-tighter uppercase">RECORDS</h2>
            <p className="text-[10px] tracking-[0.22em] text-neutral-500 uppercase mt-1">
              {hasData ? `${life.matches} matches on file · last ${stats.runs.length} kept` : 'No matches on file yet'}
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="btn-rusty px-5 py-2.5 min-h-[44px] text-xs font-bold tracking-[0.25em] cursor-pointer flex items-center gap-2"
          >
            {inputType === 'gamepad' && <ControllerGlyph role="confirm" layout={controllerLayout} size="xs" />}
            BACK
          </button>
        </div>

        <div className="overflow-y-auto pr-1 flex flex-col gap-4 min-h-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Stat label="Matches" value={life.matches} />
            <Stat label="Won / Lost" value={`${life.wins} / ${life.losses}`} />
            <Stat label="Win rate" value={pct(life.matches ? life.wins / life.matches : null)} accent />
            <Stat label="Best streak" value={life.bestStreak} />
            <Stat label="Current streak" value={life.currentStreak} />
            <Stat label="Favourite item" value={fav ? `${ITEM_METADATA[fav.item].name} x${fav.uses}` : '-'} />
            <Stat label="Fastest win" value={life.fastestWinMs === null ? '-' : formatDuration(life.fastestWinMs)} />
            <Stat label="Time played" value={formatDuration(life.playMs)} />
            <Stat label="Shots at self" value={life.shotsSelf} />
            <Stat label="Shots at Dealer" value={life.shotsDealer} />
            <Stat label="Live hits taken" value={life.liveTaken} />
            <Stat label="Live hits dealt" value={life.liveDealt} />
            <Stat label="Blood earned" value={life.bloodEarned} />
            <Stat label="Cylinders loaded" value={life.rounds} />
            <Stat label="Daily streak" value={`${life.daily.currentStreak} (best ${life.daily.bestStreak})`} />
            <Stat label="Daily record" value={`${life.daily.wins} / ${life.daily.played}`} />
          </div>

          <section aria-label="Win rate by mode and difficulty" className="border border-[#26262b] bg-[#0b0b0d] p-3 flex flex-col gap-2">
            <h3 className="text-[10px] tracking-[0.22em] text-neutral-500 uppercase border-b border-[#1e1e23] pb-1.5">Win rate by mode</h3>
            {BRANCHES.map((branch) => (
              <div key={branch} className="grid grid-cols-[88px_repeat(4,minmax(0,1fr))] gap-2 items-center text-[10px] uppercase">
                <span className="text-neutral-300 font-bold tracking-wider">{branch}</span>
                {DIFFICULTIES.map((diff) => {
                  const line = life.byMode[`${branch}:${diff}`];
                  const rate = winRate(line);
                  return (
                    <div key={diff} className="flex flex-col gap-1" title={`${branch} ${DIFF_LABEL[diff]}`}>
                      <div className="flex justify-between text-neutral-500 tabular-nums">
                        <span>{DIFF_LABEL[diff]}</span>
                        <span className="text-neutral-200 font-bold">{pct(rate)}</span>
                      </div>
                      <div className="h-1.5 bg-[#141418] border border-[#26262b]">
                        <div className="h-full bg-[#7f1d1d]" style={{ width: `${Math.round((rate ?? 0) * 100)}%` }} />
                      </div>
                      <span className="text-[9px] text-neutral-600 tabular-nums normal-case">{line ? `${line.wins}/${line.matches}` : 'no runs'}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </section>

          <section aria-label="Recent runs" className="border border-[#26262b] bg-[#0b0b0d]">
            <h3 className="text-[10px] tracking-[0.22em] text-neutral-500 uppercase border-b border-[#1e1e23] px-3 py-2">Recent runs</h3>
            {stats.runs.length === 0 ? (
              <p className="px-3 py-4 text-[11px] text-neutral-600 uppercase tracking-wider">Play a match and it will be logged here.</p>
            ) : (
              <ul className="divide-y divide-[#17171b]" data-testid="run-list">
                {stats.runs.map((run) => <RunRow key={run.id} run={run} />)}
              </ul>
            )}
          </section>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!hasData && stats.runs.length === 0}
            onClick={() => setConfirmClear(true)}
            className="px-4 py-2 min-h-[40px] text-[11px] font-bold tracking-[0.2em] uppercase border border-[#3a1212] text-red-400 bg-[#120808] hover:bg-[#250909] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            CLEAR HISTORY
          </button>
        </div>
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Clear history?"
          body="This erases every recorded run, win rate, streak and lifetime total on this device. It cannot be undone. Your saved match and settings are not touched."
          confirmLabel="ERASE"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => { clearStats(); setStats(loadStats()); setConfirmClear(false); }}
        />
      )}
    </div>
  );
};

const RunRow: React.FC<{ run: RunRecord }> = ({ run }) => {
  const when = new Date(run.endedAt);
  const items = (Object.values(run.items) as number[]).reduce((a, b) => a + b, 0);
  return (
    <li className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[96px_1fr_auto] items-center gap-3 px-3 py-2 text-[10px] uppercase tracking-wider">
      <span className="text-neutral-500 tabular-nums normal-case">
        {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
      </span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-neutral-300 min-w-0">
        <span className="font-bold">{run.mode}</span>
        <span className="text-neutral-500">{DIFF_LABEL[run.difficulty]}</span>
        {run.daily && <span className="px-1 border border-amber-900 text-amber-500">DAILY</span>}
        {!run.daily && run.dailyKey && <span className="px-1 border border-[#2e2e34] text-neutral-500">PRACTICE</span>}
        <span className="text-neutral-500 tabular-nums normal-case">
          {run.rounds} cyl · {run.shotsSelf + run.shotsDealer} shots · {items} items · {formatDuration(run.durationMs)}
        </span>
      </span>
      <span className={`font-bold ${run.won ? 'text-neutral-100' : 'text-red-500'}`}>{run.won ? 'ESCAPED' : 'DIED'}</span>
    </li>
  );
};
