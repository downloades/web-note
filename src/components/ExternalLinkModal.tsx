'use client';

import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useBackHandler } from '@/lib/useBackHandler';

interface ExternalLinkModalProps {
  href: string | null;
  onClose: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
}

export default function ExternalLinkModal({
  href,
  onClose,
  onEdit,
  onRemove,
}: ExternalLinkModalProps) {
  useBackHandler(Boolean(href), onClose);

  useEffect(() => {
    if (!href) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [href, onClose]);

  if (!href) return null;

  const handleConfirm = () => {
    const trimmed = href.trim();
    if (trimmed && !/^javascript:/i.test(trimmed)) {
      window.open(trimmed, '_blank', 'noopener,noreferrer');
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="외부 링크 연결 안내"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#148F77]/12 text-[#148F77] flex items-center justify-center shrink-0">
              <ExternalLink className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              외부 사이트로 연결
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            외부 링크로 연결됩니다. 새 탭에서 여시겠습니까?
          </p>
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-blue-600 dark:text-blue-400 break-all font-mono">
            {href}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
              >
                링크 수정
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs sm:text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                링크 제거
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              autoFocus
              onClick={handleConfirm}
              className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              확인
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
