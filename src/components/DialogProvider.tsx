'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBackHandler } from '@/lib/useBackHandler';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface AlertOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
}

interface DialogContextValue {
  showConfirm: (options: ConfirmOptions) => Promise<boolean>;
  showAlert: (options: AlertOptions) => Promise<void>;
}

const DialogContext = createContext<DialogContextValue>({
  showConfirm: async () => false,
  showAlert: async () => {},
});

interface ActiveDialog {
  kind: 'confirm' | 'alert';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const resolverRef = useRef<((val: boolean) => void) | null>(null);

  const showConfirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        kind: 'confirm',
        title: options.title || '확인',
        message: options.message,
        confirmLabel: options.confirmLabel || '확인',
        cancelLabel: options.cancelLabel || '취소',
        danger: Boolean(options.danger),
      });
    });
  }, []);

  const showAlert = useCallback((options: AlertOptions) => {
    return new Promise<void>((resolve) => {
      resolverRef.current = () => resolve();
      setDialog({
        kind: 'alert',
        title: options.title || '안내',
        message: options.message,
        confirmLabel: options.confirmLabel || '확인',
        cancelLabel: '취소',
        danger: false,
      });
    });
  }, []);

  const closeWith = useCallback((result: boolean) => {
    setDialog(null);
    const fn = resolverRef.current;
    resolverRef.current = null;
    if (fn) fn(result);
  }, []);

  useBackHandler(Boolean(dialog), () => closeWith(false));

  useEffect(() => {
    if (!dialog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWith(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialog, closeWith]);

  return (
    <DialogContext.Provider value={{ showConfirm, showAlert }}>
      {children}

      {dialog && (
        <div
          onClick={() => closeWith(false)}
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                  dialog.danger
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                    : 'bg-teal-50 dark:bg-teal-950/50 text-[#148F77]'
                )}
              >
                {dialog.danger ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <Info className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {dialog.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
                  {dialog.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {dialog.kind === 'confirm' && (
                <button
                  type="button"
                  onClick={() => closeWith(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {dialog.cancelLabel}
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => closeWith(true)}
                className={cn(
                  'px-4 py-1.5 rounded-lg text-white text-xs sm:text-sm font-semibold cursor-pointer',
                  dialog.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#148F77] hover:bg-[#0D9488]'
                )}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  return useContext(DialogContext);
}
