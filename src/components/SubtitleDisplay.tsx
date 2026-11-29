import React, { useEffect, useState, useRef } from 'react';
import { playDialogueBlip } from '../audio';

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

  useEffect(() => {
    if (!fullText) {
      setVisibleCount(0);
      return;
    }

    setVisibleCount(0);
    let idx = 0;
    const stepMs = fullText.length > 90 ? 17 : 23;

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
  }, [speaker, fullText]);

  if (!fullText) return null;

  return (
    <div
      className={`fixed ${bottomClassName} left-1/2 -translate-x-1/2 z-[140] pointer-events-none select-none w-[min(560px,88vw)] text-center px-3`}
    >
      <div className="inline-block bg-[#070709]/92 border-t border-b border-[#2b2b33] px-4 py-2.5">
        {speaker && (
          <span className="text-[10px] font-mono font-bold tracking-[0.22em] text-red-500 uppercase mr-2.5">
            {speaker}:
          </span>
        )}
        <span className="text-xs sm:text-sm font-mono text-neutral-200 leading-relaxed">
          {fullText.slice(0, visibleCount)}
        </span>
      </div>
    </div>
  );
};
