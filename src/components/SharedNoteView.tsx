'use client';

import React, { useEffect, useState } from 'react';
import {
  Clock,
  Download,
  FileText,
  Paperclip,
  Printer,
  Star,
  StickyNote,
  X,
} from 'lucide-react';
import {
  formatBytes,
  formatFullDate,
  isHtmlContent,
  sanitizeHtml,
} from '@/lib/utils';
import ExternalLinkModal from '@/components/ExternalLinkModal';

export interface SharedAttachmentItem {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  signedUrl: string | null;
}

interface SharedNoteViewProps {
  note: {
    id: string;
    title: string;
    content: string;
    created_at: string;
    updated_at: string;
    is_starred?: boolean;
  };
  folder: {
    name: string;
    color: string;
  } | null;
  expiresAt: string;
  attachments: SharedAttachmentItem[];
}

export function SharedNoteView({
  note,
  folder,
  expiresAt,
  attachments,
}: SharedNoteViewProps) {
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printIncludeHeader, setPrintIncludeHeader] = useState(true);
  const [printIncludeMeta, setPrintIncludeMeta] = useState(true);
  const [printIncludeAttachments, setPrintIncludeAttachments] = useState(true);
  const [externalLinkConfirmHref, setExternalLinkConfirmHref] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (!printPreviewOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPrintPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [printPreviewOpen]);

  const hasHtml = isHtmlContent(note.content || '');
  const safeHtml = hasHtml ? sanitizeHtml(note.content || '') : '';
  const folderName = folder?.name || '전체 쪽지함';

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8 px-4 sm:px-6 print:bg-white print:p-0">
      <div className="max-w-3xl mx-auto space-y-4 print:max-w-full print:space-y-0">
        {/* 상단 브랜드, 만료 안내 및 인쇄 버튼 (화면 전용) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#148F77] text-white flex items-center justify-center shadow-xs">
              <StickyNote className="w-4.5 h-4.5" />
            </div>
            <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Web Note 공유 쪽지
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800 text-xs font-medium text-[#148F77]">
              <Clock className="w-3.5 h-3.5" />
              <span>만료: {formatFullDate(expiresAt)}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 shadow-2xs cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" />
              인쇄
            </button>
          </div>
        </div>

        {/* 쪽지 카드 (인쇄 시 .print-only-area 적용) */}
        <article className="print-only-area bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          {/* 인쇄 전용 상단 브랜드 & 폴더 헤더 */}
          {printIncludeHeader && (
            <div className="hidden print:flex items-center justify-between pb-1.5 mb-2 border-b border-slate-200">
              <div className="flex items-center gap-1.5 text-[#148F77]">
                <StickyNote className="w-3.5 h-3.5" />
                <span className="text-[10px] font-bold tracking-wider">
                  WEB NOTE
                </span>
              </div>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-100 text-slate-700 border-slate-200"
                style={
                  folder?.color
                    ? {
                        backgroundColor: `${folder.color}1a`,
                        color: folder.color,
                        borderColor: `${folder.color}55`,
                      }
                    : undefined
                }
              >
                {folderName}
              </span>
            </div>
          )}

          <header className="px-6 py-5 print:px-0 print:pt-0 print:pb-3 border-b border-slate-100 dark:border-slate-800 print:border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl print:text-[13px] print:leading-snug font-bold text-slate-900 dark:text-slate-100 print:text-slate-900 break-words">
                {note.title || '제목 없음'}
              </h1>
              {note.is_starred && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs print:text-[9px] font-semibold bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300">
                  <Star className="w-3.5 h-3.5 print:w-2.5 print:h-2.5 fill-amber-400 text-amber-400" />
                  중요
                </span>
              )}
            </div>
            <p
              className={`text-xs print:text-[10.5px] text-slate-400 dark:text-slate-500 print:text-slate-600 ${
                !printIncludeMeta ? 'print:hidden' : ''
              }`}
            >
              작성: {formatFullDate(note.created_at)}
              {note.updated_at && note.updated_at !== note.created_at
                ? ` | 수정: ${formatFullDate(note.updated_at)}`
                : ''}
              {` | 폴더: ${folderName}`}
            </p>
          </header>

          <div className="px-6 py-6 print:px-0 print:py-3">
            {hasHtml ? (
              <div
                onClick={(e) => {
                  const anchor = (e.target as HTMLElement).closest('a');
                  const href = anchor?.getAttribute('href');
                  if (anchor && href) {
                    e.preventDefault();
                    setExternalLinkConfirmHref(href);
                  }
                }}
                className="text-sm sm:text-base print:text-[14px] leading-relaxed text-slate-800 dark:text-slate-200 print:text-slate-900 break-words [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_a]:cursor-pointer [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-2 [&_table]:border-collapse [&_table]:max-w-full [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : (
              <div className="text-sm sm:text-base print:text-[14px] text-slate-700 dark:text-slate-200 print:text-slate-900 leading-relaxed whitespace-pre-wrap break-words">
                {note.content || '(내용 없음)'}
              </div>
            )}
          </div>

          {attachments.length > 0 && (
            <section className="no-print px-6 py-4 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Paperclip className="w-3.5 h-3.5 text-[#148F77]" />
                <span>첨부파일 ({attachments.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#148F77] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {att.file_name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatBytes(att.file_size)}
                        </p>
                      </div>
                    </div>
                    {att.signedUrl ? (
                      <a
                        href={att.signedUrl}
                        download={att.file_name}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-[#148F77] hover:bg-teal-100 dark:hover:bg-teal-900/50 text-xs font-semibold flex items-center gap-1 shrink-0 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        다운로드
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400 shrink-0">
                        불가
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 인쇄 전용 하단 첨부파일 요약 (구분선 아래 줄글) */}
          {printIncludeAttachments && attachments.length > 0 && (
            <div className="hidden print:block mt-5 pt-2.5 border-t border-slate-200 break-inside-avoid">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700 shrink-0">
                  <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                  첨부파일 ({attachments.length}):
                </span>
                {attachments.map((att, idx) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1 max-w-full"
                  >
                    {idx > 0 && (
                      <span className="text-slate-300 mr-1">|</span>
                    )}
                    <span className="truncate max-w-[210px] font-medium text-slate-700">
                      {att.file_name}
                    </span>
                    <span className="text-slate-400 shrink-0">
                      ({formatBytes(att.file_size)})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* 인쇄 미리보기 모달 */}
      {printPreviewOpen && (
        <div
          onClick={() => setPrintPreviewOpen(false)}
          className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shared-print-preview-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center shrink-0">
                  <Printer className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="shared-print-preview-title"
                    className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    인쇄 미리보기
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    {note.title || '제목 없음'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="hidden sm:inline text-[11px] text-slate-400">
                  A4 &nbsp;|&nbsp; 세로 방향 &nbsp;|&nbsp; 여백: 기본
                  &nbsp;|&nbsp; 배율: 100%
                </span>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label="닫기"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-100 dark:bg-slate-950 p-4 sm:p-6">
              <div className="mx-auto max-w-[640px] bg-white text-slate-900 rounded-lg border border-slate-200 shadow-sm p-6 sm:p-8 space-y-3">
                {printIncludeHeader && (
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-1.5 text-[#148F77]">
                      <StickyNote className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold tracking-wider">
                        WEB NOTE
                      </span>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-slate-100 text-slate-700 border-slate-200"
                      style={
                        folder?.color
                          ? {
                              backgroundColor: `${folder.color}1a`,
                              color: folder.color,
                              borderColor: `${folder.color}55`,
                            }
                          : undefined
                      }
                    >
                      {folderName}
                    </span>
                  </div>
                )}

                <div className="pb-3 border-b border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[13px] font-bold text-slate-900 break-words">
                      {note.title || '제목 없음'}
                    </h3>
                    {note.is_starred && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-amber-50 border border-amber-200 text-amber-700">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        중요
                      </span>
                    )}
                  </div>

                  {printIncludeMeta && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                      <span>작성: {formatFullDate(note.created_at)}</span>
                      <span className="text-slate-300">|</span>
                      <span>수정: {formatFullDate(note.updated_at)}</span>
                      <span className="text-slate-300">|</span>
                      <span>폴더: {folderName}</span>
                    </div>
                  )}
                </div>

                <div className="pt-1">
                  {note.content ? (
                    hasHtml ? (
                      <div
                        className="text-[14px] leading-relaxed text-slate-800 break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-md [&_img]:my-2 [&_table]:border-collapse [&_table]:max-w-full [&_table]:my-2 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1"
                        dangerouslySetInnerHTML={{ __html: safeHtml }}
                      />
                    ) : (
                      <div className="text-[14px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                        {note.content}
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      (본문 내용이 없습니다.)
                    </p>
                  )}
                </div>

                {printIncludeAttachments && attachments.length > 0 && (
                  <div className="mt-4 pt-2.5 border-t border-slate-200">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-600">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700 shrink-0">
                        <Paperclip className="w-3 h-3 text-slate-500" />
                        첨부파일 ({attachments.length}):
                      </span>
                      {attachments.map((att, idx) => (
                        <span
                          key={att.id}
                          className="inline-flex items-center gap-1 max-w-full"
                        >
                          {idx > 0 && (
                            <span className="text-slate-300 mr-1">|</span>
                          )}
                          <span className="truncate max-w-[180px] font-medium text-slate-700">
                            {att.file_name}
                          </span>
                          <span className="text-slate-400 shrink-0">
                            ({formatBytes(att.file_size)})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printIncludeHeader}
                    onChange={(e) => setPrintIncludeHeader(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#148F77] cursor-pointer"
                  />
                  <span>머리글/바닥글 표시</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printIncludeMeta}
                    onChange={(e) => setPrintIncludeMeta(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#148F77] cursor-pointer"
                  />
                  <span>작성·수정일 포함</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printIncludeAttachments}
                    onChange={(e) =>
                      setPrintIncludeAttachments(e.target.checked)
                    }
                    className="w-3.5 h-3.5 rounded accent-[#148F77] cursor-pointer"
                  />
                  <span>첨부파일 목록 포함</span>
                </label>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setPrintPreviewOpen(false);
                    setTimeout(() => {
                      window.print();
                    }, 50);
                  }}
                  className="h-9 px-4 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
                >
                  인쇄하기
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  취소
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ExternalLinkModal
        href={externalLinkConfirmHref}
        onClose={() => setExternalLinkConfirmHref(null)}
      />
    </main>
  );
}
