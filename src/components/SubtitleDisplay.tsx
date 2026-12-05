import React, { useEffect, useState, useRef } from 'react';
import { playDialogueBlip } from '../audio';
import { useAccessibility, getSubtitleDurationScale, getSubtitleFontSizePx } from '../settings/accessibility';

interface SubtitleDisplayProps {
  speaker: string;
  text: string;
  subText?: string;
  bottomClassName?: string;
}

export const SubtitleDisplay: React.FC<SubtitleDisplayProps> = ({
  speaker,
  text,
  subText,
  bottomClassName = 'bottom-40 sm:bottom-10',
}) => {
  const fullText = subText ? `${text} ${subText}` : text;
  const [visibleCount, setVisibleCount] = useState(0);
  const lastBlipTimeRef = useRef(0);
  const a11y = useAccessibility();
  const durationScale = getSubtitleDurationScale();
  const fontPx = getSubtitleFontSizePx();

  useEffect(() => {
    if (!fullText) {
      setVisibleCount(0);
      return;
    }

    setVisibleCount(0);
    let idx = 0;
    const stepMs = Math.max(6, (fullText.length > 90 ? 17 : 23) * durationScale);

    const timer = setInterval(() => {
      idx += 1;
      setVisibleCount(idx);

      const ch = fullText[idx - 1];
      if (ch && ch !== ' ' && idx % 2 === 1) {
        const now = performance.now();
        if (now - lastBlipTimeRef.current >= 46) {
          lastBlipTimeRef.current = now;
          playDialogueBlip(speaker);
        }
      }

      if (idx >= fullText.length) {
        clearInterval(timer);
      }
    }, stepMs);

    return () => clearInterval(timer);
  }, [speaker, fullText, a11y.subtitleSpeed]);

  if (!fullText) return null;

  return (
    <div
      className={`fixed ${bottomClassName} left-1/2 -translate-x-1/2 z-[140] pointer-events-none select-none w-[min(640px,92vw)] text-center px-3`}
    >
      <div className="inline-block bg-[#070709]/92 border-t border-b border-[#2b2b33] px-4 py-2.5">
        {speaker && (
          <span className="font-mono font-bold tracking-[0.22em] text-red-500 uppercase mr-2.5" style={{ fontSize: `${Math.max(10, fontPx - 3)}px` }}>
            {speaker}:
          </span>
        )}
        <span className="font-mono text-neutral-200 leading-relaxed" style={{ fontSize: `${fontPx}px` }}>
          {fullText.slice(0, visibleCount)}
        </span>
      </div>
    </div>
  );
};
