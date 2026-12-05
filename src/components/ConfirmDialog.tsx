import React, { useEffect } from 'react';

interface ConfirmDialogProps {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Industrial confirm box. Escape cancels; the cancel button is the default (first) action. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title, body, confirmLabel, cancelLabel = 'CANCEL', danger = true, onConfirm, onCancel,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  return (
    <div role="alertdialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[320] flex items-center justify-center bg-black/80 p-4">
      <div className="frosted-glass-ui p-5 flex flex-col gap-4 w-full max-w-sm font-mono text-neutral-200">
        <h3 className="text-sm font-bold uppercase tracking-[0.2em] text-neutral-100 border-b border-neutral-800 pb-2">{title}</h3>
        <p className="text-xs leading-relaxed text-neutral-400 normal-case">{body}</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="btn-rusty py-2.5 min-h-[44px] text-xs font-bold tracking-[0.2em] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`py-2.5 min-h-[44px] text-xs font-bold tracking-[0.2em] uppercase cursor-pointer border ${
              danger ? 'border-red-800 bg-[#250909] text-red-300 hover:bg-[#3a0c0c]' : 'border-[#2e2e34] bg-[#121215] text-neutral-200 hover:bg-[#18181c]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
