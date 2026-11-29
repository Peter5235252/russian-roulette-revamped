/**
 * Lightweight timing helpers for loading/graphics work. Measures are always recorded (cheap, visible in the
 * browser Performance panel and via performance.getEntriesByType('measure')); console output is DEV-only.
 */
export const PERF_LOG = import.meta.env.DEV;

const canMeasure = typeof performance !== 'undefined' && typeof performance.measure === 'function';

/** Starts a measure named `rr:<name>`; call the returned function to end it. Returns elapsed ms. */
export const perfSpan = (name: string, detail?: Record<string, unknown>) => {
  const start = performance.now();
  return (extra?: Record<string, unknown>): number => {
    const end = performance.now();
    if (canMeasure) {
      try {
        performance.measure(`rr:${name}`, { start, end, detail: { ...detail, ...extra } });
      } catch {
        // Measures are diagnostics only
      }
    }
    return end - start;
  };
};

/** Sequential phases: entering a new phase ends the previous one. Re-entering the same phase is a no-op. */
export const createPhaseTracker = (prefix: string) => {
  let current: string | null = null;
  let endCurrent: (() => number) | null = null;
  const phases: Array<{ phase: string; ms: number }> = [];
  const close = () => {
    if (current && endCurrent) phases.push({ phase: current, ms: endCurrent() });
    current = null;
    endCurrent = null;
  };
  return {
    enter(phase: string) {
      if (phase === current) return;
      close();
      current = phase;
      endCurrent = perfSpan(`${prefix}:${phase}`);
    },
    /** Ends the open phase and returns every phase recorded so far. */
    finish() {
      close();
      return phases;
    },
  };
};

/** DEV-only console summary (no-op in production builds). */
export const perfLog = (label: string, data?: unknown) => {
  if (!PERF_LOG) return;
  if (data === undefined) console.info(`[perf] ${label}`);
  else console.info(`[perf] ${label}`, data);
};
