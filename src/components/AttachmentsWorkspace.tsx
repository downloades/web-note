'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import JSZip from 'jszip';
import {
  Paperclip,
  Search,
  Download,
  Trash2,
  FileText,
  Image as ImageIcon,
  FileArchive,
  Loader2,
  Eye,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Attachment, Folder, NoteWithDetails } from '@/types/database';
import {
  cn,
  formatBytes,
  formatErrorMessage,
  formatTableDate,
  isDocumentMime,
  isImageMime,
} from '@/lib/utils';
import {
  deleteAttachmentRecord,
  downloadSignedAttachment,
  fetchWorkspaceSnapshot,
  getSignedAttachmentUrl,
} from '@/lib/workspaceData';
import { AppShell, type SidebarCounts } from '@/components/AppShell';
import { FolderManageModal } from '@/components/FolderManageModal';
import { useDialog } from '@/components/DialogProvider';
import { useBackHandler } from '@/lib/useBackHandler';

type FilterTab = 'all' | 'image' | 'document' | 'other';
type SortField = 'date' | 'size' | 'name';
type SortOrder = 'desc' | 'asc';

interface AttachmentsWorkspaceProps {
  userId: string;
  userEmail: string;
}

export function AttachmentsWorkspace({
  userId,
  userEmail,
}: AttachmentsWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const { showConfirm, showAlert } = useDialog();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [notes, setNotes] = useState<NoteWithDetails[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [counts, setCounts] = useState<SidebarCounts>({
    all: 0,
    unread: 0,
    starred: 0,
    drafts: 0,
    trash: 0,
    attachments: 0,
    folders: {},
    folderTotals: {},
  });
  const [storageUsedBytes, setStorageUsedBytes] = useState(0);

  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState('');
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [zipModalOpen, setZipModalOpen] = useState(false);
  const [zipDatePreset, setZipDatePreset] = useState<
    'all' | 'today' | '7d' | '30d' | 'custom'
  >('all');
  const [zipDateFrom, setZipDateFrom] = useState('');
  const [zipDateTo, setZipDateTo] = useState('');
  const [zipOnlySelected, setZipOnlySelected] = useState(false);
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);

  useBackHandler(Boolean(previewUrl), () => {
    setPreviewUrl(null);
    setPreviewName('');
  });
  useBackHandler(zipModalOpen, () => {
    if (!zipDownloading) setZipModalOpen(false);
  });

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const snap = await fetchWorkspaceSnapshot(supabase, userId);
      setFolders(snap.folders);
      setNotes(snap.notes);
      setAttachments(snap.attachments);
      setCounts(snap.counts);
      setStorageUsedBytes(snap.storageUsedBytes);

      const recentImgs = snap.attachments
        .filter((a) => isImageMime(a.mime_type, a.file_name))
        .slice(0, 4);

      if (recentImgs.length > 0) {
        const entries = await Promise.all(
          recentImgs.map(async (img) => {
            const url = await getSignedAttachmentUrl(supabase, img.file_path);
            return [img.id, url] as const;
          })
        );
        const map: Record<string, string> = {};
        for (const [id, url] of entries) {
          if (url) map[id] = url;
        }
        setThumbUrls(map);
      }
    } catch (err) {
      const msg = formatErrorMessage(err);
      console.error('Failed to load attachments:', msg, err);
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [supabase, userId]);

  useEffect(() => {
    document.title =
      counts.attachments > 0
        ? `첨부 파일함(${counts.attachments}) : Web Note`
        : '첨부 파일함 : Web Note';
  }, [counts.attachments]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const noteMap = useMemo(() => {
    const map = new Map<string, NoteWithDetails>();
    for (const n of notes) map.set(n.id, n);
    return map;
  }, [notes]);

  const categoryCounts = useMemo(() => {
    let image = 0;
    let document = 0;
    let other = 0;
    for (const att of attachments) {
      if (isImageMime(att.mime_type, att.file_name)) image += 1;
      else if (isDocumentMime(att.mime_type, att.file_name)) document += 1;
      else other += 1;
    }
    return { all: attachments.length, image, document, other };
  }, [attachments]);

  const filteredAttachments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = attachments.filter((att) => {
      const isImg = isImageMime(att.mime_type, att.file_name);
      const isDoc = !isImg && isDocumentMime(att.mime_type, att.file_name);
      if (activeTab === 'image' && !isImg) return false;
      if (activeTab === 'document' && !isDoc) return false;
      if (activeTab === 'other' && (isImg || isDoc)) return false;

      if (q) {
        const linkedNote = noteMap.get(att.note_id);
        const inName = att.file_name.toLowerCase().includes(q);
        const inNote = (linkedNote?.title || '').toLowerCase().includes(q);
        if (!inName && !inNote) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') {
        cmp =
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      } else if (sortField === 'size') {
        cmp = Number(a.file_size || 0) - Number(b.file_size || 0);
      } else {
        cmp = a.file_name.localeCompare(b.file_name, 'ko');
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [attachments, activeTab, searchQuery, noteMap, sortField, sortOrder]);

  const recentImages = useMemo(
    () =>
      filteredAttachments
        .filter((a) => isImageMime(a.mime_type, a.file_name))
        .slice(0, 4),
    [filteredAttachments]
  );

  const handleDownload = async (att: Attachment) => {
    const ok = await downloadSignedAttachment(
      supabase,
      att.file_path,
      att.file_name
    );
    if (!ok) {
      await showAlert({
        title: '다운로드 실패',
        message: '다운로드 URL을 생성할 수 없습니다.',
      });
    }
  };

  const handleDelete = async (att: Attachment) => {
    const confirmed = await showConfirm({
      title: '첨부파일 삭제',
      message: `'${att.file_name}' 파일을 영구 삭제할까요?`,
      confirmLabel: '삭제',
      danger: true,
    });
    if (!confirmed) return;
    await deleteAttachmentRecord(supabase, att, { recordLog: true });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(att.id);
      return next;
    });
    await loadData();
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    const confirmed = await showConfirm({
      title: '선택한 첨부파일 삭제',
      message: `선택한 ${selectedIds.size}개의 파일을 영구 삭제할까요?`,
      confirmLabel: '삭제',
      danger: true,
    });
    if (!confirmed) return;

    const targets = attachments.filter((a) => selectedIds.has(a.id));
    for (const att of targets) {
      await deleteAttachmentRecord(supabase, att, { recordLog: true });
    }
    setSelectedIds(new Set());
    await loadData();
  };

  useEffect(() => {
    if (!zipModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !zipDownloading) {
        e.preventDefault();
        setZipModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zipModalOpen, zipDownloading]);

  const zipTargets = useMemo(() => {
    const base =
      zipOnlySelected && selectedIds.size > 0
        ? attachments.filter((a) => selectedIds.has(a.id))
        : attachments;

    if (zipDatePreset === 'all' && !zipDateFrom && !zipDateTo) {
      return base;
    }

    const now = new Date();
    let startMs: number | null = null;
    let endMs: number | null = null;
    if (zipDatePreset === 'today') {
      startMs = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      ).getTime();
    } else if (zipDatePreset === '7d') {
      startMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    } else if (zipDatePreset === '30d') {
      startMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    } else if (zipDatePreset === 'custom') {
      if (zipDateFrom) {
        startMs = new Date(`${zipDateFrom}T00:00:00`).getTime();
      }
      if (zipDateTo) {
        endMs = new Date(`${zipDateTo}T23:59:59`).getTime();
      }
    }

    return base.filter((a) => {
      const t = new Date(a.created_at).getTime();
      if (startMs !== null && t < startMs) return false;
      if (endMs !== null && t > endMs) return false;
      return true;
    });
  }, [
    attachments,
    selectedIds,
    zipDateFrom,
    zipDatePreset,
    zipDateTo,
    zipOnlySelected,
  ]);

  const zipTotalBytes = useMemo(
    () =>
      zipTargets.reduce((sum, att) => sum + Number(att.file_size || 0), 0),
    [zipTargets]
  );

  const openZipModal = () => {
    setZipOnlySelected(selectedIds.size > 0);
    setZipProgress(0);
    setZipDownloading(false);
    setZipModalOpen(true);
  };

  const handleBulkZipDownload = async () => {
    if (zipTargets.length === 0 || zipDownloading) return;

    setZipDownloading(true);
    setZipProgress(3);
    try {
      const zip = new JSZip();
      const noteTitleMap = new Map<string, string>();
      for (const n of notes) {
        noteTitleMap.set(n.id, n.title || '제목 없음');
      }
      const usedPaths = new Map<string, number>();
      const total = zipTargets.length;

      for (let i = 0; i < total; i++) {
        const att = zipTargets[i];
        const url = await getSignedAttachmentUrl(supabase, att.file_path);
        if (url) {
          const res = await fetch(url);
          if (res.ok) {
            const blob = await res.blob();
            const rawNoteTitle = noteTitleMap.get(att.note_id) || '제목 없음';
            const safeFolder =
              rawNoteTitle.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 60) ||
              '제목 없음';
            let safeName = att.file_name || 'attachment';
            const key = `${safeFolder}/${safeName}`;
            const count = usedPaths.get(key) ?? 0;
            if (count > 0) {
              const dotIdx = safeName.lastIndexOf('.');
              safeName =
                dotIdx > 0
                  ? `${safeName.slice(0, dotIdx)} (${count})${safeName.slice(dotIdx)}`
                  : `${safeName} (${count})`;
            }
            usedPaths.set(key, count + 1);
            zip.file(`${safeFolder}/${safeName}`, blob);
          }
        }
        setZipProgress(Math.min(75, Math.round(((i + 1) / total) * 72) + 3));
      }

      const content = await zip.generateAsync(
        { type: 'blob' },
        (metadata) => {
          setZipProgress(
            Math.min(100, 75 + Math.round(metadata.percent * 0.25))
          );
        }
      );
      setZipProgress(100);

      const blobUrl = URL.createObjectURL(content);
      const a = document.createElement('a');
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      a.href = blobUrl;
      a.download = `web-note-attachments-${ymd}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);

      setTimeout(() => {
        setZipModalOpen(false);
        setZipDownloading(false);
        setZipProgress(0);
      }, 400);
    } catch (err) {
      setZipDownloading(false);
      await showAlert({
        title: 'ZIP 다운로드 실패',
        message: formatErrorMessage(err),
      });
    }
  };

  const handlePreview = async (att: Attachment) => {
    const url = await getSignedAttachmentUrl(supabase, att.file_path);
    if (!url) {
      await showAlert({
        title: '미리보기 실패',
        message: '미리보기 URL을 생성할 수 없습니다.',
      });
      return;
    }
    setPreviewName(att.file_name);
    setPreviewUrl(url);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'name' ? 'asc' : 'desc');
    }
  };

  const getFileExt = (fileName: string) => {
    const idx = fileName.lastIndexOf('.');
    if (idx === -1 || idx === fileName.length - 1) return 'FILE';
    return fileName.slice(idx + 1).toUpperCase().slice(0, 6);
  };

  return (
    <AppShell
      userEmail={userEmail}
      folders={folders}
      counts={counts}
      storageUsedBytes={storageUsedBytes}
      onOpenFolderManage={() => setFolderModalOpen(true)}
      mobileHeaderTitle="첨부 파일함"
    >
      <main className="flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-950 overflow-hidden">
        {/* 고정 상단 헤더 + 필터 */}
        <div className="px-4 sm:px-8 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800 space-y-4 shrink-0 bg-white dark:bg-slate-950">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Paperclip className="w-5 h-5 text-slate-700 dark:text-slate-200" />
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                첨부 파일함
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                총 {attachments.length}개 · {formatBytes(storageUsedBytes)}
              </span>
            </div>

            <div className="relative w-full sm:w-72 md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="파일명, 확장자, 쪽지 제목 검색..."
                className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#148F77]/30 focus:border-[#148F77]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: 'all', label: `전체 (${categoryCounts.all})` },
                  { id: 'image', label: `이미지 (${categoryCounts.image})` },
                  {
                    id: 'document',
                    label: `문서/PDF (${categoryCounts.document})`,
                  },
                  {
                    id: 'other',
                    label: `압축/기타 (${categoryCounts.other})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors cursor-pointer',
                    activeTab === tab.id
                      ? 'bg-[#148F77] text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={attachments.length === 0}
                onClick={openZipModal}
                className="h-9 px-3.5 rounded-lg border border-[#148F77] text-xs sm:text-sm font-medium text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/30 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <FileArchive className="w-4 h-4" />
                ZIP 다운로드
                {selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="h-9 px-3.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs sm:text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  선택 삭제 ({selectedIds.size})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 독립 스크롤 컨텐츠 영역 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-5 space-y-6">

          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#148F77]" />
              <span className="text-sm">첨부파일 목록을 불러오는 중...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs sm:text-sm text-rose-800 dark:text-rose-200 space-y-2">
              <p className="font-semibold">첨부파일을 불러오지 못했습니다.</p>
              <p className="break-all opacity-90">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void loadData();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
              >
                다시 시도
              </button>
            </div>
          ) : (
            <>
              {/* 최근 업로드 이미지 카드 영역 */}
              {recentImages.length > 0 &&
                (activeTab === 'all' || activeTab === 'image') && (
                  <section className="space-y-3">
                    <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                      최근 업로드 이미지 ({recentImages.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      {recentImages.map((img) => {
                        const linkedNote = noteMap.get(img.note_id);
                        const thumb = thumbUrls[img.id];
                        return (
                          <div
                            key={img.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs flex flex-col"
                          >
                            <div className="h-32 bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                              {thumb ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={thumb}
                                  alt={img.file_name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="w-8 h-8 text-slate-300" />
                              )}
                            </div>
                            <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                              <div>
                                <div className="flex items-baseline justify-between gap-2">
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                    {img.file_name}
                                  </p>
                                  <span className="text-[11px] text-slate-400 shrink-0">
                                    {formatBytes(img.file_size)}
                                  </span>
                                </div>
                                {linkedNote && (
                                  <Link
                                    href={`/notes?noteId=${linkedNote.id}`}
                                    className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-[#148F77] truncate"
                                  >
                                    {linkedNote.folder
                                      ? `[${linkedNote.folder.name}] `
                                      : ''}
                                    {linkedNote.title}
                                  </Link>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDownload(img)}
                                className="w-full py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                다운로드
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

              {/* 전체 파일 목록 */}
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  전체 파일 목록
                </h2>

                {filteredAttachments.length === 0 ? (
                  <div className="py-16 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-400">
                    조건에 맞는 첨부파일이 없습니다.
                  </div>
                ) : (
                  <>
                    {/* 데스크톱/태블릿 테이블 (전체 너비 + 체크박스/정렬/확장자 배지/미리보기) */}
                    <div className="hidden sm:block rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={
                                  filteredAttachments.length > 0 &&
                                  filteredAttachments.every((a) =>
                                    selectedIds.has(a.id)
                                  )
                                }
                                onChange={() => {
                                  if (
                                    filteredAttachments.length > 0 &&
                                    filteredAttachments.every((a) =>
                                      selectedIds.has(a.id)
                                    )
                                  ) {
                                    setSelectedIds(new Set());
                                  } else {
                                    setSelectedIds(
                                      new Set(
                                        filteredAttachments.map((a) => a.id)
                                      )
                                    );
                                  }
                                }}
                                aria-label="전체 선택"
                                className="w-4 h-4 rounded border-slate-300 accent-[#148F77] cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => toggleSort('name')}
                                className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                파일명
                                <ArrowUpDown className="w-3 h-3" />
                              </button>
                            </th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              유형
                            </th>
                            <th className="py-3 px-4">연결된 쪽지</th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort('date')}
                                className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                업로드 일시
                                <ArrowUpDown className="w-3 h-3" />
                              </button>
                            </th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort('size')}
                                className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                크기
                                <ArrowUpDown className="w-3 h-3" />
                              </button>
                            </th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">
                              관리
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                          {filteredAttachments.map((att) => {
                            const linkedNote = noteMap.get(att.note_id);
                            const isImg = isImageMime(
                              att.mime_type,
                              att.file_name
                            );
                            const isZip = /\.(zip|rar|7z|tar|gz)$/i.test(
                              att.file_name
                            );
                            const ext = getFileExt(att.file_name);
                            return (
                              <tr
                                key={att.id}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
                              >
                                <td className="py-3 pl-4 pr-2">
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.has(att.id)}
                                    onChange={() => {
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(att.id))
                                          next.delete(att.id);
                                        else next.add(att.id);
                                        return next;
                                      });
                                    }}
                                    aria-label={`${att.file_name} 선택`}
                                    className="w-4 h-4 rounded border-slate-300 accent-[#148F77] cursor-pointer"
                                  />
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {isImg ? (
                                      <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                                    ) : isZip ? (
                                      <FileArchive className="w-4 h-4 text-amber-600 shrink-0" />
                                    ) : (
                                      <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                                    )}
                                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[380px]">
                                      {att.file_name}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                    {ext}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  {linkedNote ? (
                                    <Link
                                      href={`/notes?noteId=${linkedNote.id}`}
                                      className="text-slate-600 dark:text-slate-300 hover:text-[#148F77] hover:underline truncate block max-w-[300px]"
                                    >
                                      {linkedNote.folder
                                        ? `[${linkedNote.folder.name}] `
                                        : ''}
                                      {linkedNote.title || '제목 없음'}
                                    </Link>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                                  {formatTableDate(att.created_at)}
                                </td>
                                <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                                  {formatBytes(att.file_size)}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    {isImg && (
                                      <button
                                        type="button"
                                        onClick={() => handlePreview(att)}
                                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Eye className="w-3 h-3" />
                                        미리보기
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDownload(att)}
                                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Download className="w-3 h-3" />
                                      다운로드
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(att)}
                                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      삭제
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* 모바일 전용 카드 리스트 (360px 가로 스크롤 방지) */}
                    <div className="sm:hidden space-y-2.5">
                      {filteredAttachments.map((att) => {
                        const linkedNote = noteMap.get(att.note_id);
                        return (
                          <div
                            key={att.id}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {att.file_name}
                              </span>
                              <span className="text-xs text-slate-400 shrink-0">
                                {formatBytes(att.file_size)}
                              </span>
                            </div>
                            {linkedNote && (
                              <Link
                                href={`/notes?noteId=${linkedNote.id}`}
                                className="block text-xs text-[#148F77] truncate"
                              >
                                {linkedNote.folder
                                  ? `[${linkedNote.folder.name}] `
                                  : ''}
                                {linkedNote.title || '제목 없음'}
                              </Link>
                            )}
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[11px] text-slate-400">
                                {formatTableDate(att.created_at)}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDownload(att)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  다운로드
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(att)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-rose-600 cursor-pointer"
                                >
                                  삭제
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {/* 이미지 미리보기 모달 */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="max-w-3xl max-h-[85vh] bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <span className="text-sm font-semibold truncate text-slate-800 dark:text-slate-100">
                {previewName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={previewName}
                className="max-w-full max-h-[70vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}

      <FolderManageModal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        folders={folders}
        folderCounts={counts.folderTotals || counts.folders}
        onCreateFolder={async (name, color) => {
          const nextOrder =
            folders.length > 0
              ? Math.max(...folders.map((f) => f.sort_order)) + 1
              : 0;
          const { error } = await supabase
            .from('folders')
            .insert({ user_id: userId, name, color, sort_order: nextOrder });
          if (error) throw error;
          await loadData();
        }}
        onUpdateFolder={async (id, name, color) => {
          const { error } = await supabase
            .from('folders')
            .update({ name, color })
            .eq('id', id);
          if (error) throw error;
          await loadData();
        }}
        onDeleteFolder={async (id) => {
          const { error } = await supabase
            .from('folders')
            .delete()
            .eq('id', id);
          if (error) throw error;
          await loadData();
        }}
        onReorderFolders={async (orderedIds) => {
          await Promise.all(
            orderedIds.map((id, idx) =>
              supabase.from('folders').update({ sort_order: idx }).eq('id', id)
            )
          );
          await loadData();
        }}
      />

      {/* 첨부파일 ZIP 일괄 다운로드 모달 */}
      {zipModalOpen && (
        <div
          onClick={() => {
            if (!zipDownloading) setZipModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="zip-modal-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center">
                  <FileArchive className="w-4.5 h-4.5" />
                </div>
                <h2
                  id="zip-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  첨부파일 ZIP 다운로드
                </h2>
              </div>
              <button
                type="button"
                disabled={zipDownloading}
                onClick={() => setZipModalOpen(false)}
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {selectedIds.size > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={zipDownloading}
                    onClick={() => setZipOnlySelected(true)}
                    className={cn(
                      'flex-1 h-8 rounded-lg border font-medium transition cursor-pointer',
                      zipOnlySelected
                        ? 'bg-[#148F77] border-[#148F77] text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    선택한 파일만 ({selectedIds.size}개)
                  </button>
                  <button
                    type="button"
                    disabled={zipDownloading}
                    onClick={() => setZipOnlySelected(false)}
                    className={cn(
                      'flex-1 h-8 rounded-lg border font-medium transition cursor-pointer',
                      !zipOnlySelected
                        ? 'bg-[#148F77] border-[#148F77] text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    기간별 전체
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  기간 선택
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: '전체' },
                      { id: 'today', label: '오늘' },
                      { id: '7d', label: '최근 7일' },
                      { id: '30d', label: '최근 30일' },
                      { id: 'custom', label: '직접 선택' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={zipDownloading}
                      onClick={() => setZipDatePreset(opt.id)}
                      className={cn(
                        'h-8 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer',
                        zipDatePreset === opt.id
                          ? 'bg-[#148F77] border-[#148F77] text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {zipDatePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        시작일
                      </label>
                      <input
                        type="date"
                        value={zipDateFrom}
                        onChange={(e) => setZipDateFrom(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        종료일
                      </label>
                      <input
                        type="date"
                        value={zipDateTo}
                        onChange={(e) => setZipDateTo(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 건수 및 총 용량 */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  대상 파일:{' '}
                  <strong className="text-[#148F77] text-sm">
                    {zipTargets.length}개
                  </strong>
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  총 용량: {formatBytes(zipTotalBytes)}
                </span>
              </div>

              {/* 진행률 바 */}
              {zipDownloading && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      파일 압축 및 다운로드 중...
                    </span>
                    <span className="font-bold text-[#148F77] tabular-nums">
                      {zipProgress}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#148F77] rounded-full transition-all duration-150"
                      style={{ width: `${zipProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={zipDownloading}
                onClick={() => setZipModalOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={zipDownloading || zipTargets.length === 0}
                onClick={() => void handleBulkZipDownload()}
                className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                {zipDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                다운로드
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
