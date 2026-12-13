'use client';

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Search,
  Trash2,
  FolderInput,
  Star,
  Paperclip,
  Pencil,
  Printer,
  Download,
  FileText,
  Image as ImageIcon,
  FileArchive,
  UploadCloud,
  X,
  ArrowLeft,
  Loader2,
  Eye,
  StickyNote,
  Send,
  Save,
  Mail,
  MailOpen,
  RotateCcw,
  ChevronDown,
  CheckCircle2,
  Share2,
  Copy,
  Check,
  Keyboard,
  Clock,
  Link2,
  RefreshCw,
  FileSpreadsheet,
  CopyPlus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type {
  Attachment,
  Folder,
  NoteShare,
  NoteWithDetails,
} from '@/types/database';
import {
  cn,
  formatBytes,
  formatErrorMessage,
  formatFullDate,
  formatListDate,
  isHtmlContent,
  isImageMime,
  MAX_ATTACHMENTS_PER_NOTE,
  sanitizeHtml,
  stripHtml,
} from '@/lib/utils';
import {
  clearAllDeviceReadsForNote,
  deleteAttachmentRecord,
  downloadSignedAttachment,
  fetchWorkspaceSnapshot,
  getSignedAttachmentUrl,
  setDeviceNotesRead,
  uploadSingleAttachmentWithProgress,
  validateAttachmentBatch,
} from '@/lib/workspaceData';
import { AppShell, type SidebarCounts } from '@/components/AppShell';
import ExternalLinkModal from '@/components/ExternalLinkModal';
import { FolderManageModal } from '@/components/FolderManageModal';
import { RichNoteEditor } from '@/components/RichNoteEditor';
import { WebSelect } from '@/components/WebSelect';
import { usePreferences } from '@/components/PreferencesProvider';
import { useDialog } from '@/components/DialogProvider';
import { useBackHandler } from '@/lib/useBackHandler';

type QuickFilter = 'all' | 'unread' | 'starred' | 'attachments';

interface AdvancedSearchOptions {
  scope: 'all' | 'title' | 'content';
  targetBox: string; // 'current' | 'all' | 'starred' | 'drafts' | folderId
  datePreset: 'all' | 'today' | '7d' | '30d' | 'custom';
  dateFrom: string;
  dateTo: string;
  hasAttachment: boolean;
  includeTrash: boolean;
}

const DEFAULT_ADV_SEARCH: AdvancedSearchOptions = {
  scope: 'all',
  targetBox: 'current',
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  hasAttachment: false,
  includeTrash: false,
};

interface NotesWorkspaceProps {
  userId: string;
  userEmail: string;
}

interface UploadProgressItem {
  name: string;
  size: number;
  loaded: number;
  status: 'waiting' | 'uploading' | 'done' | 'error';
}

const LIST_WIDTH_KEY = 'web-note-list-width-v1';

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  const lowerQuery = trimmed.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQuery ? (
      <mark
        key={idx}
        className="bg-amber-200/85 dark:bg-amber-500/35 text-slate-900 dark:text-amber-100 rounded-xs px-0.5"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

type ShareDurationPreset = '1d' | '7d' | '14d' | '30d' | 'custom';
const MAX_SHARE_DAYS = 30;
const MAX_SHARE_MS = MAX_SHARE_DAYS * 24 * 60 * 60 * 1000;

function formatRemainingTime(expiresAt: string, nowMs = Date.now()): string {
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (diffMs <= 0) return '만료됨';
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}일 ${hours}시간 남음`;
  if (hours > 0) return `${hours}시간 ${minutes}분 남음`;
  if (minutes > 0) return `${minutes}분 남음`;
  return '1분 미만 남음';
}

function formatShortExpiry(expiresAt: string): string {
  const d = new Date(expiresAt);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day} ${hour}:${min}`;
}

function formatNumericDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${min}`;
}

function formatDeletedLogDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hour = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${year}년 ${month}월 ${day}일 ${hour}시 ${min}분 ${sec}초`;
}

function toDatetimeLocalValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hour}:${min}`;
}

function resolveExpiresAtFromPreset(
  preset: ShareDurationPreset,
  customValue: string
): { iso?: string; error?: string } {
  const nowMs = Date.now();
  if (preset === '1d') {
    return { iso: new Date(nowMs + 24 * 60 * 60 * 1000).toISOString() };
  }
  if (preset === '7d') {
    return { iso: new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString() };
  }
  if (preset === '14d') {
    return { iso: new Date(nowMs + 14 * 24 * 60 * 60 * 1000).toISOString() };
  }
  if (preset === '30d') {
    return { iso: new Date(nowMs + MAX_SHARE_MS).toISOString() };
  }
  if (!customValue) {
    return { error: '만료 날짜와 시간을 선택해 주세요.' };
  }
  const parsedMs = new Date(customValue).getTime();
  if (!Number.isFinite(parsedMs)) {
    return { error: '올바른 날짜 형식이 아닙니다.' };
  }
  if (parsedMs <= nowMs) {
    return { error: '만료 시각은 현재 시각 이후로만 설정할 수 있습니다.' };
  }
  if (parsedMs - nowMs > MAX_SHARE_MS) {
    return {
      error: '공유 링크 기한은 생성 시점 기준 최대 30일까지 설정할 수 있습니다.',
    };
  }
  return { iso: new Date(parsedMs).toISOString() };
}

function generateRandomShareToken(): string {
  const tokenBytes = new Uint8Array(18);
  crypto.getRandomValues(tokenBytes);
  return Array.from(tokenBytes, (b) => b.toString(16).padStart(2, '0')).join(
    ''
  );
}

export function NotesWorkspace({ userId, userEmail }: NotesWorkspaceProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { preferences, loaded: prefsLoaded } = usePreferences();
  const { showConfirm, showAlert } = useDialog();
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [notes, setNotes] = useState<NoteWithDetails[]>([]);
  const [counts, setCounts] = useState<SidebarCounts>({
    all: 0,
    unread: 0,
    starred: 0,
    drafts: 0,
    shared: 0,
    trash: 0,
    attachments: 0,
    folders: {},
    folderTotals: {},
  });
  const [storageUsedBytes, setStorageUsedBytes] = useState(0);

  const [activeBox, setActiveBox] = useState<string>(
    () => searchParams.get('box') || preferences.defaultBox || 'all'
  );
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [advOpen, setAdvOpen] = useState(false);
  const [advSubMenu, setAdvSubMenu] = useState<'scope' | 'box' | 'date' | null>(
    null
  );
  const [advDraft, setAdvDraft] =
    useState<AdvancedSearchOptions>(DEFAULT_ADV_SEARCH);
  const [advApplied, setAdvApplied] =
    useState<AdvancedSearchOptions>(DEFAULT_ADV_SEARCH);
  const advSearchRef = useRef<HTMLDivElement | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);
  const readerMoveMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() =>
    searchParams.get('noteId')
  );
  const [readerOpen, setReaderOpen] = useState<boolean>(() =>
    Boolean(searchParams.get('noteId') || searchParams.get('compose') === '1')
  );

  // PC 3단 리사이저 너비
  const [listWidth, setListWidth] = useState<number>(520);
  const isResizingRef = useRef(false);

  // 모바일 화면 전환 ('list' | 'detail')
  const [mobileView, setMobileView] = useState<'list' | 'detail'>(() =>
    searchParams.get('noteId') || searchParams.get('compose') === '1'
      ? 'detail'
      : 'list'
  );

  // 폴더 이동 드롭다운 & 폴더 관리 모달
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [showReaderMoveMenu, setShowReaderMoveMenu] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(
    () => searchParams.get('manageFolders') === '1'
  );

  // 작성 / 수정 에디터 상태
  const [isComposing, setIsComposing] = useState(
    () => searchParams.get('compose') === '1'
  );
  const [isNewComposeSession, setIsNewComposeSession] = useState(
    () => searchParams.get('compose') === '1'
  );
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftFolderId, setDraftFolderId] = useState<string>('');
  const [draftStarred, setDraftStarred] = useState(false);
  const [existingAttachments, setExistingAttachments] = useState<Attachment[]>(
    []
  );
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveDone, setSaveDone] = useState(false);
  const [uploadItems, setUploadItems] = useState<UploadProgressItem[]>([]);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const savingLockRef = useRef(false);
  const [autoSavedAt, setAutoSavedAt] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);

  // 임시저장 확인 모달
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  // 이미지 미리보기 URL 모달
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string>('');

  // 단축키 안내 모달 & 공유 링크 모달 & 외부 링크 이동 확인 모달
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [externalLinkConfirmHref, setExternalLinkConfirmHref] = useState<
    string | null
  >(null);
  const [activeShare, setActiveShare] = useState<NoteShare | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [sharePreset, setSharePreset] = useState<ShareDurationPreset>('1d');
  const [shareCustomDate, setShareCustomDate] = useState('');
  const [shareNowTick, setShareNowTick] = useState(() => Date.now());

  // 인쇄 미리보기 모달 상태
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printIncludeHeader, setPrintIncludeHeader] = useState(true);
  const [printIncludeMeta, setPrintIncludeMeta] = useState(true);
  const [printIncludeAttachments, setPrintIncludeAttachments] = useState(true);
  const [noteCopied, setNoteCopied] = useState(false);

  // 엑셀(.xlsx) 내보내기 모달 상태
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelDatePreset, setExcelDatePreset] = useState<
    'all' | 'today' | '7d' | '30d' | 'custom'
  >('all');
  const [excelDateFrom, setExcelDateFrom] = useState('');
  const [excelDateTo, setExcelDateTo] = useState('');
  const [excelOnlySelected, setExcelOnlySelected] = useState(false);
  const [excelExporting, setExcelExporting] = useState(false);
  const [excelProgress, setExcelProgress] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const lastSavedSignatureRef = useRef<string>('');
  const autoSavedNoteIdRef = useRef<string | null>(null);
  const realtimeSubscribedRef = useRef(false);
  const userSwitchedBoxRef = useRef(false);
  const latestDraftRef = useRef({
    title: '',
    content: '',
    folderId: '',
    starred: false,
    editingNoteId: null as string | null,
  });

  useEffect(() => {
    latestDraftRef.current = {
      title: draftTitle,
      content: draftContent,
      folderId: draftFolderId,
      starred: draftStarred,
      editingNoteId,
    };
  }, [draftTitle, draftContent, draftFolderId, draftStarred, editingNoteId]);

  // 설정의 '기본 시작 폴더'가 localStorage에서 로드되면 즉시 반영
  useEffect(() => {
    if (!prefsLoaded) return;
    if (
      !searchParams.get('box') &&
      !searchParams.get('noteId') &&
      searchParams.get('compose') !== '1' &&
      !userSwitchedBoxRef.current
    ) {
      const target = preferences.defaultBox || 'all';
      const timer = setTimeout(() => {
        setActiveBox(target);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [prefsLoaded, preferences.defaultBox, searchParams]);

  // 저장된 목록 너비 복원
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LIST_WIDTH_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 340 && parsed <= 820) {
          setTimeout(() => setListWidth(parsed), 0);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // PC 리사이저 드래그 이벤트
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;
      // 좌측 사이드바(240px) 제외 기준
      const next = Math.min(820, Math.max(340, e.clientX - 240));
      setListWidth(next);
    };
    const handleMouseUp = () => {
      if (!isResizingRef.current) return;
      isResizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      try {
        localStorage.setItem(LIST_WIDTH_KEY, String(listWidth));
      } catch {
        // ignore
      }
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [listWidth]);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoadError(null);
    try {
      const snap = await fetchWorkspaceSnapshot(supabase, userId);
      if (seq !== loadSeqRef.current) return;
      setFolders(snap.folders);
      setNotes(snap.notes);
      setCounts(snap.counts);
      setStorageUsedBytes(snap.storageUsedBytes);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      const msg = formatErrorMessage(err);
      console.error('Failed to load workspace:', msg, err);
      setLoadError(msg);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [supabase, userId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);
  // PC ↔ 모바일 실시간 동기화 (Supabase Realtime + 포커스/가시성/폴링 폴백)
  useEffect(() => {
    let syncTimer: ReturnType<typeof setTimeout> | null = null;
    realtimeSubscribedRef.current = false;

    const triggerSync = (immediate = false) => {
      if (syncTimer) clearTimeout(syncTimer);
      if (immediate) {
        void loadData();
        return;
      }
      syncTimer = setTimeout(() => {
        void loadData();
      }, 300);
    };

    const channel = supabase
      .channel(`web-note-realtime-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes' },
        () => triggerSync(false)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'folders' },
        () => triggerSync(false)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attachments' },
        () => triggerSync(false)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'note_reads' },
        () => triggerSync(false)
      )
      .subscribe((status) => {
        realtimeSubscribedRef.current = status === 'SUBSCRIBED';
      });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerSync(true);
      }
    };
    const handleOnline = () => triggerSync(true);

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    // Realtime 미연결/절전 복귀 대비 백그라운드 폴링 폴백
    let tickCount = 0;
    const pollInterval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      tickCount += 1;
      if (!realtimeSubscribedRef.current || tickCount % 6 === 0) {
        void loadData();
      }
    }, 5000);

    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      realtimeSubscribedRef.current = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId, loadData]);

  // 이미 알림 권한이 허용된 기기의 푸시 구독 정보 자동 동기화
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!sub || cancelled) return;
        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: json.keys,
          }),
        });
      } catch {
        // ignore silent push sync errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const startNewCompose = useCallback(() => {
    const defaultFolder = folders.some((f) => f.id === activeBox)
      ? activeBox
      : '';
    autoSavedNoteIdRef.current = null;
    setSaveDone(false);
    setIsNewComposeSession(true);
    setEditingNoteId(null);
    setDraftTitle('');
    setDraftContent('');
    setDraftFolderId(defaultFolder);
    setDraftStarred(activeBox === 'starred');
    setExistingAttachments([]);
    setQueuedFiles([]);
    setEditorError(null);
    setAutoSavedAt(null);
    lastSavedSignatureRef.current = '||';
    setIsComposing(true);
    setReaderOpen(true);
    setMobileView('detail');
  }, [activeBox, folders]);

  useEffect(() => {
    const qBox = searchParams.get('box');
    const qNoteId = searchParams.get('noteId');
    const qCompose = searchParams.get('compose');
    if (!qBox && !qNoteId && qCompose !== '1') return;

    const timer = setTimeout(() => {
      if (qBox) setActiveBox(qBox);
      if (qNoteId) {
        setActiveNoteId(qNoteId);
        setIsComposing(false);
        setReaderOpen(true);
        setMobileView('detail');
      }
      if (qCompose === '1') {
        startNewCompose();
      }
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const guardUnsavedCompose = useCallback(
    (action: () => void, forceConfirm = false) => {
      if (isComposing) {
        const hasMeaningfulContent =
          draftTitle.trim().length > 0 ||
          stripHtml(draftContent).trim().length > 0 ||
          /<(img|table|hr)\b/i.test(draftContent) ||
          queuedFiles.length > 0;
        if (!hasMeaningfulContent) {
          action();
          return;
        }
        if (forceConfirm) {
          setPendingAction(() => action);
          return;
        }
        const sig = `${draftTitle}|${draftContent}|${draftFolderId}`;
        if (sig !== lastSavedSignatureRef.current || queuedFiles.length > 0) {
          setPendingAction(() => action);
          return;
        }
      }
      action();
    },
    [draftContent, draftFolderId, draftTitle, isComposing, queuedFiles.length]
  );

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (advSearchRef.current && !advSearchRef.current.contains(target)) {
        setAdvOpen(false);
        setAdvSubMenu(null);
      }
      if (moveMenuRef.current && !moveMenuRef.current.contains(target)) {
        setShowMoveMenu(false);
      }
      if (
        readerMoveMenuRef.current &&
        !readerMoveMenuRef.current.contains(target)
      ) {
        setShowReaderMoveMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdvOpen(false);
        setAdvSubMenu(null);
        setShowMoveMenu(false);
        setShowReaderMoveMenu(false);
        setPreviewUrl(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isAdvActive = useMemo(() => {
    return (
      advApplied.scope !== 'all' ||
      advApplied.targetBox !== 'current' ||
      advApplied.datePreset !== 'all' ||
      Boolean(advApplied.dateFrom) ||
      Boolean(advApplied.dateTo) ||
      advApplied.hasAttachment ||
      advApplied.includeTrash
    );
  }, [advApplied]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const effectiveBox =
      advApplied.targetBox === 'current' ? activeBox : advApplied.targetBox;

    // 날짜 범위 계산
    let startMs: number | null = null;
    let endMs: number | null = null;
    const now = new Date();
    if (advApplied.datePreset === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      startMs = start.getTime();
    } else if (advApplied.datePreset === '7d') {
      startMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    } else if (advApplied.datePreset === '30d') {
      startMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    } else if (advApplied.datePreset === 'custom') {
      if (advApplied.dateFrom) {
        startMs = new Date(`${advApplied.dateFrom}T00:00:00`).getTime();
      }
      if (advApplied.dateTo) {
        endMs = new Date(`${advApplied.dateTo}T23:59:59`).getTime();
      }
    }

    return notes.filter((note) => {
      if (effectiveBox === 'trash') {
        if (!note.is_deleted) return false;
      } else {
        if (note.is_deleted && !advApplied.includeTrash) return false;
        if (!note.is_deleted) {
          if (effectiveBox === 'shared') {
            if (
              !note.active_share ||
              new Date(note.active_share.expires_at).getTime() <= shareNowTick
            ) {
              return false;
            }
          } else if (effectiveBox === 'drafts') {
            if (!note.is_draft) return false;
          } else {
            if (note.is_draft) return false;
            if (effectiveBox === 'unread' && note.is_read) return false;
            if (effectiveBox === 'starred' && !note.is_starred) return false;
            if (
              effectiveBox !== 'all' &&
              effectiveBox !== 'unread' &&
              effectiveBox !== 'starred' &&
              note.folder_id !== effectiveBox
            ) {
              return false;
            }
          }
        }
      }

      if (quickFilter === 'unread' && note.is_read) return false;
      if (quickFilter === 'starred' && !note.is_starred) return false;
      if (
        (quickFilter === 'attachments' || advApplied.hasAttachment) &&
        (!note.attachments || note.attachments.length === 0)
      ) {
        return false;
      }

      if (startMs !== null || endMs !== null) {
        const noteTime = new Date(note.updated_at || note.created_at).getTime();
        if (startMs !== null && noteTime < startMs) return false;
        if (endMs !== null && noteTime > endMs) return false;
      }

      if (q) {
        const titleLower = note.title.toLowerCase();
        const contentLower = stripHtml(note.content).toLowerCase();
        const folderLower = (note.folder?.name || '').toLowerCase();

        if (advApplied.scope === 'title') {
          if (!titleLower.includes(q)) return false;
        } else if (advApplied.scope === 'content') {
          if (!contentLower.includes(q)) return false;
        } else {
          if (
            !titleLower.includes(q) &&
            !contentLower.includes(q) &&
            !folderLower.includes(q)
          ) {
            return false;
          }
        }
      }

      return true;
    });
  }, [notes, activeBox, quickFilter, searchQuery, advApplied, shareNowTick]);

  const activeNote = useMemo(() => {
    if (!readerOpen || !activeNoteId) return null;
    return notes.find((n) => n.id === activeNoteId) || null;
  }, [notes, activeNoteId, readerOpen]);

  const isReadStatusDisabled =
    activeBox === 'drafts' ||
    activeBox === 'shared' ||
    activeBox === 'trash';

  const activeBoxLabel = useMemo(() => {
    if (activeBox === 'all') return '전체 쪽지함';
    if (activeBox === 'unread') return '안 읽은 쪽지';
    if (activeBox === 'starred') return '중요 보관함';
    if (activeBox === 'drafts') return '임시 보관함';
    if (activeBox === 'shared') return '공유된 쪽지';
    if (activeBox === 'trash') return '휴지통';
    const found = folders.find((f) => f.id === activeBox);
    return found ? found.name : '전체 쪽지함';
  }, [activeBox, folders]);

  // 브라우저 탭 제목 동적 업데이트 (안 읽은 개수/보관함 개수 포함, 0이면 미표시)
  useEffect(() => {
    if (isComposing) {
      document.title = `${editingNoteId ? '쪽지 수정' : '쪽지 쓰기'} : Web Note`;
    } else if (readerOpen && activeNote) {
      document.title = `${activeNote.title || '제목 없음'} : Web Note`;
    } else {
      let badgeCount = 0;
      if (activeBox === 'all') badgeCount = counts.all;
      else if (activeBox === 'unread') badgeCount = counts.unread;
      else if (activeBox === 'starred') badgeCount = counts.starred;
      else if (activeBox === 'drafts') badgeCount = counts.drafts;
      else if (activeBox === 'shared') badgeCount = counts.shared ?? 0;
      else if (activeBox === 'trash') badgeCount = counts.trash;
      else badgeCount = counts.folders[activeBox] || 0;

      document.title =
        badgeCount > 0
          ? `${activeBoxLabel}(${badgeCount}) : Web Note`
          : `${activeBoxLabel} : Web Note`;
    }
  }, [
    isComposing,
    editingNoteId,
    readerOpen,
    activeNote,
    activeBox,
    activeBoxLabel,
    counts,
    loading,
  ]);

  const startEditNote = (note: NoteWithDetails) => {
    autoSavedNoteIdRef.current = null;
    setSaveDone(false);
    setIsNewComposeSession(false);
    setEditingNoteId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setDraftFolderId(note.folder_id || '');
    setDraftStarred(note.is_starred);
    setExistingAttachments(note.attachments || []);
    setQueuedFiles([]);
    setEditorError(null);
    setAutoSavedAt(null);
    lastSavedSignatureRef.current = `${note.title}|${note.content}|${note.folder_id || ''}`;
    setIsComposing(true);
    setReaderOpen(true);
    setMobileView('detail');
  };

  const startDuplicateNote = (note: NoteWithDetails) => {
    setSaveDone(false);
    autoSavedNoteIdRef.current = null;
    setIsNewComposeSession(true);
    setEditingNoteId(null);
    setDraftTitle(note.title ? `${note.title} (복사본)` : '');
    setDraftContent(note.content || '');
    setDraftFolderId(note.folder_id || '');
    setDraftStarred(false);
    setExistingAttachments([]);
    setQueuedFiles([]);
    setEditorError(null);
    setAutoSavedAt(null);
    lastSavedSignatureRef.current = '||';
    setIsComposing(true);
    setReaderOpen(true);
    setMobileView('detail');
  };

  const excelTargets = useMemo(() => {
    const base =
      excelOnlySelected && selectedIds.size > 0
        ? filteredNotes.filter((n) => selectedIds.has(n.id))
        : filteredNotes;

    if (excelDatePreset === 'all' && !excelDateFrom && !excelDateTo) {
      return base;
    }

    const now = new Date();
    let startMs: number | null = null;
    let endMs: number | null = null;
    if (excelDatePreset === 'today') {
      startMs = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      ).getTime();
    } else if (excelDatePreset === '7d') {
      startMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    } else if (excelDatePreset === '30d') {
      startMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    } else if (excelDatePreset === 'custom') {
      if (excelDateFrom) {
        startMs = new Date(`${excelDateFrom}T00:00:00`).getTime();
      }
      if (excelDateTo) {
        endMs = new Date(`${excelDateTo}T23:59:59`).getTime();
      }
    }

    return base.filter((n) => {
      const t = new Date(n.updated_at || n.created_at).getTime();
      if (startMs !== null && t < startMs) return false;
      if (endMs !== null && t > endMs) return false;
      return true;
    });
  }, [
    excelDateFrom,
    excelDatePreset,
    excelDateTo,
    excelOnlySelected,
    filteredNotes,
    selectedIds,
  ]);

  const excelEstimatedBytes = useMemo(() => {
    let bytes = 8192; // xlsx base overhead
    for (const n of excelTargets) {
      bytes += new Blob([n.title || '', n.content || '']).size;
    }
    return bytes;
  }, [excelTargets]);

  const openExcelModal = () => {
    setExcelOnlySelected(selectedIds.size > 0);
    setExcelProgress(0);
    setExcelExporting(false);
    setExcelModalOpen(true);
  };

  const handleExportExcel = async () => {
    if (excelTargets.length === 0 || excelExporting) return;
    setExcelExporting(true);
    setExcelProgress(5);

    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Web Note';
      workbook.created = new Date();

      const safeSheetName =
        activeBoxLabel.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || '쪽지 목록';
      const sheet = workbook.addWorksheet(safeSheetName);
      sheet.columns = [
        { header: '보관함', key: 'box', width: 16 },
        { header: '폴더', key: 'folder', width: 16 },
        { header: '제목', key: 'title', width: 32 },
        { header: '내용', key: 'content', width: 52 },
        { header: '중요', key: 'starred', width: 8 },
        { header: '상태', key: 'status', width: 10 },
        { header: '첨부파일명', key: 'attachments', width: 28 },
        { header: '작성일', key: 'createdAt', width: 22 },
        { header: '수정일', key: 'updatedAt', width: 22 },
        { header: '본문 이미지', key: 'images', width: 28 },
      ];

      const headerRow = sheet.getRow(1);
      headerRow.height = 24;
      headerRow.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF148F77' },
        };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      const total = excelTargets.length;
      for (let i = 0; i < total; i++) {
        const n = excelTargets[i];
        const bodyText = isHtmlContent(n.content)
          ? stripHtml(n.content)
          : n.content || '';
        const fileNames = (n.attachments || [])
          .map((a) => a.file_name)
          .join(', ');
        const statusLabel = n.is_deleted
          ? '휴지통'
          : n.is_draft
            ? '임시저장'
            : n.is_read
              ? '읽음'
              : '안읽음';

        const row = sheet.addRow({
          box: activeBoxLabel,
          folder: n.folder?.name || '전체 쪽지함',
          title: n.title || '제목 없음',
          content: bodyText,
          starred: n.is_starred ? '중요' : '',
          status: statusLabel,
          attachments: fileNames,
          createdAt: formatFullDate(n.created_at),
          updatedAt: formatFullDate(n.updated_at || n.created_at),
          images: '',
        });
        row.alignment = { vertical: 'top', wrapText: true };

        // 본문에 복붙된 모든 base64 이미지를 엑셀 셀(J열, K열...)에 전부 삽입
        const imgMatches = Array.from(
          (n.content || '').matchAll(
            /<img[^>]+src=["'](data:image\/([a-z0-9+.-]+);base64,([^"']+))["']/gi
          )
        );
        if (imgMatches.length > 0) {
          row.height = 100;
          const rowIndex0 = row.number - 1;
          for (let imgIdx = 0; imgIdx < imgMatches.length; imgIdx++) {
            const match = imgMatches[imgIdx];
            const extRaw = match[2].toLowerCase();
            const isNativeExcelExt =
              extRaw === 'png' ||
              extRaw === 'jpeg' ||
              extRaw === 'jpg' ||
              extRaw === 'gif';
            const rawDataUrl = match[1];
            const colIndex0 = 9 + imgIdx;
            const colNum = colIndex0 + 1;
            const colObj = sheet.getColumn(colNum);
            if (!colObj.width || colObj.width < 26) {
              colObj.width = 26;
            }
            if (imgIdx > 0 && !headerRow.getCell(colNum).value) {
              const extraHeader = headerRow.getCell(colNum);
              extraHeader.value = `본문 이미지 ${imgIdx + 1}`;
              extraHeader.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FF148F77' },
              };
              extraHeader.font = {
                bold: true,
                color: { argb: 'FFFFFFFF' },
                size: 11,
              };
              extraHeader.alignment = {
                vertical: 'middle',
                horizontal: 'center',
              };
            }
            try {
              const prepared = await new Promise<{
                width: number;
                height: number;
                base64: string;
                extension: 'png' | 'jpeg' | 'gif';
              }>((resolve) => {
                const imgEl = new window.Image();
                imgEl.onload = () => {
                  const nw = imgEl.naturalWidth || 160;
                  const nh = imgEl.naturalHeight || 110;
                  const scale = Math.min(180 / nw, 110 / nh, 1);
                  const dims = {
                    width: Math.max(24, Math.round(nw * scale)),
                    height: Math.max(24, Math.round(nh * scale)),
                  };
                  if (isNativeExcelExt) {
                    resolve({
                      ...dims,
                      base64: rawDataUrl,
                      extension:
                        extRaw === 'jpg'
                          ? 'jpeg'
                          : (extRaw as 'png' | 'jpeg' | 'gif'),
                    });
                    return;
                  }
                  try {
                    const canvas = document.createElement('canvas');
                    canvas.width = nw;
                    canvas.height = nh;
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                      ctx.drawImage(imgEl, 0, 0);
                      resolve({
                        ...dims,
                        base64: canvas.toDataURL('image/png'),
                        extension: 'png',
                      });
                      return;
                    }
                  } catch {
                    // fallback below
                  }
                  resolve({
                    ...dims,
                    base64: rawDataUrl,
                    extension: 'png',
                  });
                };
                imgEl.onerror = () =>
                  resolve({
                    width: 160,
                    height: 110,
                    base64: rawDataUrl,
                    extension: 'png',
                  });
                imgEl.src = rawDataUrl;
              });
              const imageId = workbook.addImage({
                base64: prepared.base64,
                extension: prepared.extension,
              });
              sheet.addImage(imageId, {
                tl: { col: colIndex0, row: rowIndex0 },
                ext: { width: prepared.width, height: prepared.height },
              });
            } catch {
              // ignore unsupported image format
            }
          }
        }

        setExcelProgress(Math.min(85, Math.round(((i + 1) / total) * 80) + 5));
        if (i % 5 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      setExcelProgress(100);

      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const safeBoxName = activeBoxLabel.replace(/[\\/:*?"<>|\s]+/g, '_');
      a.href = url;
      a.download = `web-note-${safeBoxName}-${ymd}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setTimeout(() => {
        setExcelModalOpen(false);
        setExcelExporting(false);
        setExcelProgress(0);
      }, 400);
    } catch (err) {
      setExcelExporting(false);
      await showAlert({
        title: '엑셀 내보내기 실패',
        message: formatErrorMessage(err),
      });
    }
  };

  const handleSelectNote = useCallback(
    async (note: NoteWithDetails) => {
      guardUnsavedCompose(async () => {
        setPrintPreviewOpen(false);
        setShareModalOpen(false);
        setNoteCopied(false);
        setSaveDone(false);
        setIsNewComposeSession(false);
        setIsComposing(false);
        setActiveNoteId(note.id);
        setReaderOpen(true);
        setMobileView('detail');

        if (!note.is_read) {
          setNotes((prev) =>
            prev.map((n) => (n.id === note.id ? { ...n, is_read: true } : n))
          );
          await setDeviceNotesRead(
            supabase,
            userId,
            [{ id: note.id, version: note.updated_at || note.created_at }],
            true
          );
          await loadData();
        }
      });
    },
    [guardUnsavedCompose, loadData, supabase, userId]
  );

  const handleCloseReader = useCallback(() => {
    setPrintPreviewOpen(false);
    setShareModalOpen(false);
    setSaveDone(false);
    setIsNewComposeSession(false);
    setIsComposing(false);
    setReaderOpen(false);
    setActiveNoteId(null);
    setMobileView('list');
  }, []);

  // 모바일 자체 뒤로가기 버튼 대응 (모달/에디터/열람 화면 순차 닫기)
  useBackHandler(readerOpen, () => guardUnsavedCompose(handleCloseReader));
  useBackHandler(Boolean(pendingAction), () => setPendingAction(null));
  useBackHandler(shareModalOpen, () => setShareModalOpen(false));
  useBackHandler(Boolean(previewUrl), () => {
    setPreviewUrl(null);
    setPreviewName('');
  });
  useBackHandler(shortcutsModalOpen, () => setShortcutsModalOpen(false));
  useBackHandler(printPreviewOpen, () => setPrintPreviewOpen(false));
  useBackHandler(excelModalOpen, () => {
    if (!excelExporting) setExcelModalOpen(false);
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setShareNowTick(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const openShareModal = useCallback(
    async (note: NoteWithDetails) => {
      setShareModalOpen(true);
      setShareLoading(true);
      setShareError(null);
      setShareCopied(false);
      setSharePreset('1d');
      setShareCustomDate(
        toDatetimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000))
      );
      setShareNowTick(Date.now());
      setActiveShare(null);
      try {
        const nowIso = new Date().toISOString();
        const { data, error } = await supabase
          .from('note_shares')
          .select('*')
          .eq('note_id', note.id)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(1);
        if (error) throw error;
        setActiveShare(data && data.length > 0 ? (data[0] as NoteShare) : null);
      } catch (err) {
        setShareError(formatErrorMessage(err));
      } finally {
        setShareLoading(false);
      }
    },
    [supabase]
  );

  const handleCreateShareLink = useCallback(async () => {
    if (!activeNote) return;
    const resolved = resolveExpiresAtFromPreset(sharePreset, shareCustomDate);
    if (resolved.error || !resolved.iso) {
      setShareError(resolved.error || '만료 기한을 확인해 주세요.');
      return;
    }

    setShareLoading(true);
    setShareError(null);
    setShareCopied(false);
    try {
      const token = generateRandomShareToken();
      const { data, error } = await supabase
        .from('note_shares')
        .insert({
          note_id: activeNote.id,
          user_id: userId,
          token,
          expires_at: resolved.iso,
        })
        .select('*')
        .single();
      if (error) throw error;
      setActiveShare(data as NoteShare);
      setShareNowTick(Date.now());
      await loadData();
    } catch (err) {
      setShareError(formatErrorMessage(err));
    } finally {
      setShareLoading(false);
    }
  }, [activeNote, loadData, shareCustomDate, sharePreset, supabase, userId]);

  const handleUpdateShareExpiry = useCallback(async () => {
    if (!activeShare) return;
    const resolved = resolveExpiresAtFromPreset(sharePreset, shareCustomDate);
    if (resolved.error || !resolved.iso) {
      setShareError(resolved.error || '만료 기한을 확인해 주세요.');
      return;
    }

    setShareLoading(true);
    setShareError(null);
    try {
      const { data, error } = await supabase
        .from('note_shares')
        .update({ expires_at: resolved.iso })
        .eq('id', activeShare.id)
        .select('*')
        .single();
      if (error) throw error;
      setActiveShare(data as NoteShare);
      setShareNowTick(Date.now());
      await loadData();
    } catch (err) {
      setShareError(formatErrorMessage(err));
    } finally {
      setShareLoading(false);
    }
  }, [activeShare, loadData, shareCustomDate, sharePreset, supabase]);

  const handleRegenerateShareToken = useCallback(async () => {
    if (!activeShare) return;
    setShareLoading(true);
    setShareError(null);
    setShareCopied(false);
    try {
      const nextToken = generateRandomShareToken();
      const { data, error } = await supabase
        .from('note_shares')
        .update({ token: nextToken })
        .eq('id', activeShare.id)
        .select('*')
        .single();
      if (error) throw error;
      setActiveShare(data as NoteShare);
      await loadData();
    } catch (err) {
      setShareError(formatErrorMessage(err));
    } finally {
      setShareLoading(false);
    }
  }, [activeShare, loadData, supabase]);

  const handleDeleteShareLink = useCallback(async () => {
    if (!activeShare) return;
    setShareLoading(true);
    setShareError(null);
    try {
      const { error } = await supabase
        .from('note_shares')
        .delete()
        .eq('id', activeShare.id);
      if (error) throw error;
      setActiveShare(null);
      setShareCopied(false);
      await loadData();
    } catch (err) {
      setShareError(formatErrorMessage(err));
    } finally {
      setShareLoading(false);
    }
  }, [activeShare, loadData, supabase]);

  const handleCopyShareLink = useCallback(async () => {
    if (!activeShare) return;
    const shareUrl = `${window.location.origin}/s/${activeShare.token}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setShareError('클립보드 복사에 실패했습니다.');
    }
  }, [activeShare]);

  const handleToggleStar = async (
    note: NoteWithDetails,
    e?: React.MouseEvent
  ) => {
    e?.stopPropagation();
    const nextStar = !note.is_starred;
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, is_starred: nextStar } : n))
    );
    const { data: updated, error } = await supabase
      .from('notes')
      .update({ is_starred: nextStar })
      .eq('id', note.id)
      .select('updated_at')
      .single();
    if (error) {
      await showAlert({
        title: '중요 표시 변경 실패',
        message: formatErrorMessage(error),
      });
      await loadData();
      return;
    }
    if (note.is_read && updated?.updated_at) {
      await setDeviceNotesRead(
        supabase,
        userId,
        [{ id: note.id, version: updated.updated_at }],
        true
      );
    }
    await loadData();
  };

  const handleToggleRead = async (
    note: NoteWithDetails,
    e?: React.MouseEvent
  ) => {
    e?.stopPropagation();
    const nextRead = !note.is_read;
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, is_read: nextRead } : n))
    );
    await setDeviceNotesRead(
      supabase,
      userId,
      [{ id: note.id, version: note.updated_at || note.created_at }],
      nextRead
    );
    await loadData();
  };

  const handleSelectAll = () => {
    if (
      filteredNotes.length > 0 &&
      filteredNotes.every((n) => selectedIds.has(n.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredNotes.map((n) => n.id)));
    }
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);

    if (activeBox === 'trash') {
      const confirmed = await showConfirm({
        title: '쪽지 완전 삭제',
        message: `선택한 ${ids.length}개의 쪽지를 휴지통에서 완전 삭제할까요?\n연결된 첨부파일도 함께 영구 삭제됩니다.`,
        confirmLabel: '완전 삭제',
        danger: true,
      });
      if (!confirmed) return;

      const toDelete = notes.filter((n) => ids.includes(n.id));
      for (const note of toDelete) {
        for (const att of note.attachments || []) {
          await supabase.storage.from('attachments').remove([att.file_path]);
        }
      }
      await supabase.from('notes').delete().in('id', ids);
    } else {
      const { error } = await supabase
        .from('notes')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .in('id', ids);
      if (error) {
        await showAlert({
          title: '오류',
          message: `휴지통 이동 실패: ${formatErrorMessage(error)}`,
        });
        return;
      }
      await supabase
        .from('attachment_deletion_logs')
        .delete()
        .in('note_id', ids);
    }

    setSelectedIds(new Set());
    if (activeNoteId && ids.includes(activeNoteId)) {
      handleCloseReader();
    }
    await loadData();
  };

  const handleBulkRestore = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const readIds = new Set(
      notes.filter((n) => ids.includes(n.id) && n.is_read).map((n) => n.id)
    );
    const { data: updatedRows } = await supabase
      .from('notes')
      .update({ is_deleted: false, deleted_at: null })
      .in('id', ids)
      .select('id, updated_at');
    if (readIds.size > 0 && updatedRows && updatedRows.length > 0) {
      const readItems = updatedRows
        .filter((r) => readIds.has(r.id) && r.updated_at)
        .map((r) => ({ id: r.id, version: r.updated_at }));
      if (readItems.length > 0) {
        await setDeviceNotesRead(supabase, userId, readItems, true);
      }
    }
    setSelectedIds(new Set());
    await loadData();
  };

  const handleBulkSetRead = async (isRead: boolean) => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const items = notes
      .filter((n) => ids.includes(n.id))
      .map((n) => ({ id: n.id, version: n.updated_at || n.created_at }));
    await setDeviceNotesRead(supabase, userId, items, isRead);
    setSelectedIds(new Set());
    await loadData();
  };

  const handleBulkToggleStar = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const selectedNotes = notes.filter((n) => ids.includes(n.id));
    const readIds = new Set(
      selectedNotes.filter((n) => n.is_read).map((n) => n.id)
    );
    const allStarred = selectedNotes.every((n) => n.is_starred);
    const { data: updatedRows } = await supabase
      .from('notes')
      .update({ is_starred: !allStarred })
      .in('id', ids)
      .select('id, updated_at');
    if (readIds.size > 0 && updatedRows && updatedRows.length > 0) {
      const readItems = updatedRows
        .filter((r) => readIds.has(r.id) && r.updated_at)
        .map((r) => ({ id: r.id, version: r.updated_at }));
      if (readItems.length > 0) {
        await setDeviceNotesRead(supabase, userId, readItems, true);
      }
    }
    setSelectedIds(new Set());
    await loadData();
  };

  const handleBulkMoveFolder = async (targetFolderId: string | null) => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const readIds = new Set(
      notes.filter((n) => ids.includes(n.id) && n.is_read).map((n) => n.id)
    );
    const { data: updatedRows } = await supabase
      .from('notes')
      .update({
        folder_id: targetFolderId,
        is_draft: false,
        is_deleted: false,
        deleted_at: null,
      })
      .in('id', ids)
      .select('id, updated_at');
    if (readIds.size > 0 && updatedRows && updatedRows.length > 0) {
      const readItems = updatedRows
        .filter((r) => readIds.has(r.id) && r.updated_at)
        .map((r) => ({ id: r.id, version: r.updated_at }));
      if (readItems.length > 0) {
        await setDeviceNotesRead(supabase, userId, readItems, true);
      }
    }
    setShowMoveMenu(false);
    setSelectedIds(new Set());
    await loadData();
  };

  const handleMoveSingleFolder = async (
    note: NoteWithDetails,
    targetFolderId: string | null
  ) => {
    const { data: updated } = await supabase
      .from('notes')
      .update({
        folder_id: targetFolderId,
        is_draft: false,
        is_deleted: false,
        deleted_at: null,
      })
      .eq('id', note.id)
      .select('updated_at')
      .single();
    if (note.is_read && updated?.updated_at) {
      await setDeviceNotesRead(
        supabase,
        userId,
        [{ id: note.id, version: updated.updated_at }],
        true
      );
    }
    setShowReaderMoveMenu(false);
    await loadData();
  };

  const handleDeleteSingleNote = async (note: NoteWithDetails) => {
    if (note.is_deleted || activeBox === 'trash') {
      const confirmed = await showConfirm({
        title: '쪽지 완전 삭제',
        message: `'${note.title || '제목 없음'}' 쪽지를 완전 삭제할까요?\n첨부파일도 함께 삭제됩니다.`,
        confirmLabel: '완전 삭제',
        danger: true,
      });
      if (!confirmed) return;
      for (const att of note.attachments || []) {
        await supabase.storage.from('attachments').remove([att.file_path]);
      }
      await supabase.from('notes').delete().eq('id', note.id);
    } else {
      const { error } = await supabase
        .from('notes')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', note.id);
      if (error) {
        await showAlert({
          title: '오류',
          message: `휴지통 이동 실패: ${formatErrorMessage(error)}`,
        });
        return;
      }
      await supabase
        .from('attachment_deletion_logs')
        .delete()
        .eq('note_id', note.id);
    }
    handleCloseReader();
    await loadData();
  };

  const handleRestoreSingleNote = async (note: NoteWithDetails) => {
    const { data: updated } = await supabase
      .from('notes')
      .update({ is_deleted: false, deleted_at: null })
      .eq('id', note.id)
      .select('updated_at')
      .single();
    if (note.is_read && updated?.updated_at) {
      await setDeviceNotesRead(
        supabase,
        userId,
        [{ id: note.id, version: updated.updated_at }],
        true
      );
    }
    handleCloseReader();
    await loadData();
  };

  const addFilesToQueue = (filesList: FileList | File[]) => {
    const incoming = Array.from(filesList);
    if (incoming.length === 0) return;
    const currentTotal = existingAttachments.length + queuedFiles.length;
    const err = validateAttachmentBatch(currentTotal, incoming);
    if (err) {
      setEditorError(err);
      void showAlert({
        title: '파일 첨부 제한',
        message: err,
      });
      return;
    }
    setEditorError(null);
    setQueuedFiles((prev) => [...prev, ...incoming]);
  };

  const handleRemoveExistingAttachment = async (att: Attachment) => {
    try {
      await deleteAttachmentRecord(supabase, att);
      setExistingAttachments((prev) => prev.filter((a) => a.id !== att.id));
      await supabase
        .from('notes')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', att.note_id);
      await loadData();
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : '첨부파일 삭제에 실패했습니다.'
      );
    }
  };

  const saveNote = useCallback(
    async (asDraft: boolean, isAutoSave = false) => {
      if (savingLockRef.current) return false;
      const cur = latestDraftRef.current;
      const curTitle = isAutoSave ? cur.title : draftTitle;
      const curContent = isAutoSave ? cur.content : draftContent;
      const curFolderId = isAutoSave ? cur.folderId : draftFolderId;
      const curStarred = isAutoSave ? cur.starred : draftStarred;
      const curEditingId = isAutoSave ? cur.editingNoteId : editingNoteId;

      if (isAutoSave && !curTitle.trim() && !curContent.trim()) {
        return false;
      }
      const title = curTitle.trim() || '제목 없음';

      savingLockRef.current = true;
      if (isAutoSave) {
        try {
          localStorage.setItem(
            'web-note-autosave-backup-v1',
            JSON.stringify({
              title: curTitle,
              content: curContent,
              folderId: curFolderId,
              updatedAt: Date.now(),
            })
          );
        } catch {
          // ignore
        }
      } else {
        setSaving(true);
      }
      setEditorError(null);

      try {
        let noteId = curEditingId;
        const basePayload = {
          user_id: userId,
          folder_id: curFolderId || null,
          title,
          content: curContent,
          is_starred: curStarred,
          is_draft: asDraft,
          is_read: false,
        };
        const fullPayload = {
          ...basePayload,
          is_deleted: false,
          deleted_at: null,
        };
        const isMissingTrashCol = (errObj: {
          code?: string;
          message?: string;
        } | null) =>
          Boolean(
            errObj &&
              (errObj.code === '42703' ||
                errObj.code === 'PGRST204' ||
                errObj.message?.includes('is_deleted') ||
                errObj.message?.includes('deleted_at'))
          );

        if (noteId) {
          let { error } = await supabase
            .from('notes')
            .update({ ...fullPayload, updated_at: new Date().toISOString() })
            .eq('id', noteId);
          if (error && isMissingTrashCol(error)) {
            const retry = await supabase
              .from('notes')
              .update({ ...basePayload, updated_at: new Date().toISOString() })
              .eq('id', noteId);
            error = retry.error;
          }
          if (error) throw error;
        } else {
          let { data, error } = await supabase
            .from('notes')
            .insert(fullPayload)
            .select('id')
            .single();
          if (error && isMissingTrashCol(error)) {
            const retry = await supabase
              .from('notes')
              .insert(basePayload)
              .select('id')
              .single();
            data = retry.data;
            error = retry.error;
          }
          if (error) throw error;
          if (!data) throw new Error('저장된 쪽지 ID를 확인할 수 없습니다.');
          noteId = data.id;
          latestDraftRef.current.editingNoteId = noteId;
          if (isAutoSave) {
            setEditingNoteId(noteId);
            autoSavedNoteIdRef.current = noteId;
          }
        }

        if (!isAutoSave && queuedFiles.length > 0 && noteId) {
          const controller = new AbortController();
          uploadAbortRef.current = controller;
          const initialItems: UploadProgressItem[] = queuedFiles.map((f) => ({
            name: f.name,
            size: f.size,
            loaded: 0,
            status: 'waiting',
          }));
          setUploadItems(initialItems);

          try {
            for (let i = 0; i < queuedFiles.length; i++) {
              const file = queuedFiles[i];
              setUploadItems((prev) =>
                prev.map((item, idx) =>
                  idx === i ? { ...item, status: 'uploading' } : item
                )
              );

              await uploadSingleAttachmentWithProgress(
                supabase,
                userId,
                noteId,
                file,
                (loaded) => {
                  setUploadItems((prev) =>
                    prev.map((item, idx) =>
                      idx === i
                        ? {
                            ...item,
                            loaded: Math.min(loaded, item.size),
                            status: 'uploading',
                          }
                        : item
                    )
                  );
                },
                controller.signal
              );

              setUploadItems((prev) =>
                prev.map((item, idx) =>
                  idx === i
                    ? { ...item, loaded: item.size, status: 'done' }
                    : item
                )
              );
            }
            setQueuedFiles([]);
          } finally {
            uploadAbortRef.current = null;
            setUploadItems([]);
          }
        }

        lastSavedSignatureRef.current = `${curTitle}|${curContent}|${curFolderId}`;

        if (isAutoSave) {
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, '0');
          const mm = String(now.getMinutes()).padStart(2, '0');
          const ss = String(now.getSeconds()).padStart(2, '0');
          setAutoSavedAt(`${hh}:${mm}:${ss}`);
          await loadData();
        } else {
          if (noteId) {
            await clearAllDeviceReadsForNote(supabase, noteId);
          }
          // 명시적 저장/임시저장 시 자동저장 임시 추적 해제
          const wasAutoSavedDraft =
            Boolean(curEditingId) && autoSavedNoteIdRef.current === curEditingId;
          const wasExistingDraft =
            Boolean(curEditingId) &&
            notes.some((n) => n.id === curEditingId && n.is_draft);
          autoSavedNoteIdRef.current = null;
          try {
            localStorage.removeItem('web-note-autosave-backup-v1');
          } catch {
            // ignore
          }
          setIsNewComposeSession(false);
          setIsComposing(false);
          if (noteId) setActiveNoteId(noteId);
          setReaderOpen(true);
          if (asDraft) {
            setSaveDone(false);
            setActiveBox('drafts');
          } else {
            setSaveDone(true);
            if (noteId) {
              const isNewOrDraftPublish =
                !curEditingId || wasAutoSavedDraft || wasExistingDraft;
              // 새 쪽지 저장 또는 쪽지 수정 시 본인의 다른 구독 기기(PC/모바일)에 Web Push 발송
              void (async () => {
                try {
                  let excludeEndpoint: string | undefined;
                  if (
                    typeof window !== 'undefined' &&
                    'serviceWorker' in navigator &&
                    'PushManager' in window
                  ) {
                    const reg = await navigator.serviceWorker.ready;
                    const sub = await reg.pushManager.getSubscription();
                    excludeEndpoint = sub?.endpoint;
                  }
                  await fetch('/api/push/notify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    keepalive: true,
                    body: JSON.stringify({
                      title: isNewOrDraftPublish
                        ? 'Web Note · 새 쪽지'
                        : 'Web Note · 쪽지 수정',
                      body: title,
                      url: `/notes?noteId=${noteId}`,
                      excludeEndpoint,
                    }),
                  });
                } catch {
                  // ignore push notification errors
                }
              })();
            }
          }
          await loadData();
        }
        return true;
      } catch (err) {
        if (!isAutoSave) {
          const msg = formatErrorMessage(err) || '쪽지 저장에 실패했습니다.';
          setEditorError(msg);
          void showAlert({
            title: '쪽지 저장 실패',
            message: msg,
          });
        }
        return false;
      } finally {
        savingLockRef.current = false;
        if (!isAutoSave) setSaving(false);
      }
    },
    [
      draftTitle,
      draftContent,
      draftFolderId,
      draftStarred,
      editingNoteId,
      notes,
      queuedFiles,
      supabase,
      userId,
      loadData,
      showAlert,
    ]
  );

  // 전역 키보드 단축키
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Ctrl/Cmd + Enter: 작성/수정 중 즉시 저장
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isComposing) {
        e.preventDefault();
        void saveNote(false, false);
        return;
      }

      // Ctrl/Cmd + K: 검색창 포커스
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (excelModalOpen) {
          e.preventDefault();
          if (!excelExporting) setExcelModalOpen(false);
          return;
        }
        if (printPreviewOpen) {
          e.preventDefault();
          setPrintPreviewOpen(false);
          return;
        }
        if (shortcutsModalOpen) {
          e.preventDefault();
          setShortcutsModalOpen(false);
          return;
        }
        if (shareModalOpen) {
          e.preventDefault();
          setShareModalOpen(false);
          return;
        }
        if (previewUrl) {
          e.preventDefault();
          setPreviewUrl(null);
          return;
        }
        if (pendingAction) {
          e.preventDefault();
          setPendingAction(null);
          return;
        }
        if (advOpen) {
          e.preventDefault();
          setAdvOpen(false);
          return;
        }
        if (!folderModalOpen && (isComposing || readerOpen)) {
          e.preventDefault();
          guardUnsavedCompose(handleCloseReader);
          return;
        }
      }

      if (
        isEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        folderModalOpen ||
        shortcutsModalOpen ||
        shareModalOpen ||
        excelModalOpen ||
        printPreviewOpen ||
        pendingAction ||
        previewUrl
      ) {
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        guardUnsavedCompose(startNewCompose);
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen(true);
        return;
      }

      if (
        !isComposing &&
        filteredNotes.length > 0 &&
        (e.key === 'ArrowDown' ||
          e.key === 'ArrowUp' ||
          e.key.toLowerCase() === 'j' ||
          e.key.toLowerCase() === 'k')
      ) {
        e.preventDefault();
        const isNext = e.key === 'ArrowDown' || e.key.toLowerCase() === 'j';
        const curIdx = activeNoteId
          ? filteredNotes.findIndex((n) => n.id === activeNoteId)
          : -1;
        const nextIdx =
          curIdx === -1
            ? 0
            : isNext
              ? Math.min(filteredNotes.length - 1, curIdx + 1)
              : Math.max(0, curIdx - 1);
        const targetNote = filteredNotes[nextIdx];
        if (targetNote && targetNote.id !== activeNoteId) {
          void handleSelectNote(targetNote);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isComposing,
    readerOpen,
    shortcutsModalOpen,
    shareModalOpen,
    excelModalOpen,
    excelExporting,
    printPreviewOpen,
    previewUrl,
    pendingAction,
    advOpen,
    folderModalOpen,
    activeNoteId,
    filteredNotes,
    saveNote,
    startNewCompose,
    guardUnsavedCompose,
    handleCloseReader,
    handleSelectNote,
  ]);

  // 10초마다 안정적으로 동작하는 자동 임시저장 (타이핑해도 타이머가 초기화되지 않음)
  useEffect(() => {
    if (!isComposing || !preferences.autoSaveDraft) return;
    const timer = setInterval(() => {
      const cur = latestDraftRef.current;
      const sig = `${cur.title}|${cur.content}|${cur.folderId}`;
      if (
        sig !== lastSavedSignatureRef.current &&
        (cur.title.trim().length > 0 || cur.content.trim().length > 0)
      ) {
        void saveNote(true, true);
      }
    }, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComposing, preferences.autoSaveDraft, userId]);

  // 브라우저 탭 닫기/새로고침 시: 자동저장 이후 추가 수정사항이 있을 때만 경고 (추가 수정 없으면 경고 없이 닫히고 임시보관함에 유지)
  useEffect(() => {
    if (!isComposing) return;
    const hasMeaningfulContent =
      draftTitle.trim().length > 0 ||
      stripHtml(draftContent).trim().length > 0 ||
      /<(img|table|hr)\b/i.test(draftContent);
    const sig = `${draftTitle}|${draftContent}|${draftFolderId}`;
    const hasUnsavedChanges =
      (sig !== lastSavedSignatureRef.current && hasMeaningfulContent) ||
      queuedFiles.length > 0;

    if (!hasUnsavedChanges) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [
    isComposing,
    draftTitle,
    draftContent,
    draftFolderId,
    queuedFiles.length,
    autoSavedAt,
  ]);

  const handleDownloadAttachment = async (
    att: Attachment,
    e?: React.MouseEvent
  ) => {
    e?.stopPropagation();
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

  const handlePreviewImage = async (att: Attachment) => {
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

  // 폴더 CRUD
  const handleCreateFolder = async (name: string, color: string) => {
    const nextOrder =
      folders.length > 0
        ? Math.max(...folders.map((f) => f.sort_order)) + 1
        : 0;
    const { error } = await supabase.from('folders').insert({
      user_id: userId,
      name,
      color,
      sort_order: nextOrder,
    });
    if (error) throw error;
    await loadData();
  };

  const handleUpdateFolder = async (
    id: string,
    name: string,
    color: string
  ) => {
    const { error } = await supabase
      .from('folders')
      .update({ name, color })
      .eq('id', id);
    if (error) throw error;
    await loadData();
  };

  const handleDeleteFolder = async (id: string) => {
    const { error } = await supabase.from('folders').delete().eq('id', id);
    if (error) throw error;
    if (activeBox === id) setActiveBox('all');
    await loadData();
  };

  const handleReorderFolders = async (orderedIds: string[]) => {
    await Promise.all(
      orderedIds.map((id, idx) =>
        supabase.from('folders').update({ sort_order: idx }).eq('id', id)
      )
    );
    await loadData();
  };

  return (
    <AppShell
      userEmail={userEmail}
      folders={folders}
      counts={counts}
      storageUsedBytes={storageUsedBytes}
      activeBox={activeBox}
      onSelectBox={(box) => {
        guardUnsavedCompose(() => {
          userSwitchedBoxRef.current = true;
          setActiveBox(box);
          setQuickFilter('all');
          setSelectedIds(new Set());
          setIsComposing(false);
          setReaderOpen(false);
          setActiveNoteId(null);
          setMobileView('list');
          router.replace(`/notes?box=${encodeURIComponent(box)}`, {
            scroll: false,
          });
        });
      }}
      onComposeClick={() => guardUnsavedCompose(startNewCompose)}
      onOpenFolderManage={() => setFolderModalOpen(true)}
      mobileHeaderTitle={
        mobileView === 'detail'
          ? isComposing
            ? editingNoteId && !isNewComposeSession
              ? '쪽지 수정'
              : '새 쪽지 쓰기'
            : activeNote?.title || activeBoxLabel
          : activeBoxLabel
      }
      mobileHeaderLeft={
        mobileView === 'detail' ? (
          <button
            type="button"
            onClick={() => guardUnsavedCompose(handleCloseReader)}
            aria-label="목록으로 돌아가기"
            className="p-1.5 -ml-1 rounded-lg hover:bg-white/10 flex items-center gap-1 text-xs cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>목록</span>
          </button>
        ) : undefined
      }
    >
      {/* 2단 (네이버 메일 스타일 넓은 목록 + 리사이저 + 우측 본문/에디터) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* 중앙 쪽지 목록 패널 (열람/작성 모드일 때는 전체 영역을 덮도록 숨김) */}
        {!readerOpen && (
        <section
          className={cn(
            'no-print flex-col bg-white dark:bg-slate-900 min-h-0 min-w-0 flex-1 w-full',
            mobileView === 'detail' ? 'hidden md:flex' : 'flex'
          )}
        >
          {/* 상단 네이버 메일 스타일 액션 툴바 */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
            {/* 1행: 현재 함 제목 + 검색창 */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {activeBoxLabel}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  {filteredNotes.length}
                </span>
              </div>

              {/* 실시간 검색창 + 상세 검색 팝오버 */}
              <div
                ref={advSearchRef}
                className="relative w-full sm:w-80 md:w-96 flex items-center"
              >
                <div className="relative flex-1 flex items-center h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus-within:ring-2 focus-within:ring-[#148F77]/30 focus-within:border-[#148F77]">
                  <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="쪽지 검색... (Ctrl+K 또는 /)"
                    className="flex-1 min-w-0 h-full px-2.5 text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAdvDraft(advApplied);
                      setAdvOpen((v) => !v);
                    }}
                    className={cn(
                      'h-full px-3 border-l border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 shrink-0 rounded-r-lg transition-colors cursor-pointer',
                      isAdvActive || advOpen
                        ? 'text-[#148F77] bg-teal-50/70 dark:bg-teal-950/40'
                        : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    )}
                  >
                    <span>상세</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* 네이버 메일 스타일 상세 검색 팝오버 (보낸사람/받는사람 제외) */}
                {advOpen && (
                  <form
                    onMouseDown={() => setAdvSubMenu(null)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      setAdvApplied(advDraft);
                      setAdvSubMenu(null);
                      setAdvOpen(false);
                    }}
                    className="absolute right-0 top-12 z-40 w-full sm:w-[490px] max-w-[calc(100vw-2rem)] p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-3.5"
                  >
                    {/* 내용 */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                      <label className="w-16 shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        내용
                      </label>
                      <div className="flex-1 flex items-center gap-2">
                        <div
                          className="relative shrink-0"
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setAdvSubMenu((m) =>
                                m === 'scope' ? null : 'scope'
                              )
                            }
                            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 min-w-[92px] cursor-pointer"
                          >
                            <span>
                              {advDraft.scope === 'all'
                                ? '전체'
                                : advDraft.scope === 'title'
                                  ? '제목만'
                                  : '본문만'}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>
                          {advSubMenu === 'scope' && (
                            <div className="absolute left-0 top-10 z-50 w-32 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
                              {(
                                [
                                  { value: 'all', label: '전체' },
                                  { value: 'title', label: '제목만' },
                                  { value: 'content', label: '본문만' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setAdvDraft((prev) => ({
                                      ...prev,
                                      scope: opt.value,
                                    }));
                                    setAdvSubMenu(null);
                                  }}
                                  className={cn(
                                    'w-full text-left px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer',
                                    advDraft.scope === opt.value
                                      ? 'text-[#148F77] font-semibold bg-teal-50/60 dark:bg-teal-950/30'
                                      : 'text-slate-700 dark:text-slate-200'
                                  )}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="검색어 입력"
                          className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                        />
                      </div>
                    </div>

                    {/* 쪽지함 (스크롤 지원 웹 드롭다운) */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                      <label className="w-16 shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        쪽지함
                      </label>
                      <div
                        className="relative flex-1 min-w-0"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setAdvSubMenu((m) => (m === 'box' ? null : 'box'))
                          }
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate">
                            {advDraft.targetBox === 'current'
                              ? '현재 쪽지함'
                              : advDraft.targetBox === 'all'
                                ? '전체 쪽지함'
                                : advDraft.targetBox === 'unread'
                                  ? '안 읽은 쪽지'
                                  : advDraft.targetBox === 'starred'
                                    ? '중요 보관함'
                                    : advDraft.targetBox === 'drafts'
                                      ? '임시 보관함'
                                      : `폴더: ${folders.find((f) => f.id === advDraft.targetBox)?.name || ''}`}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                        {advSubMenu === 'box' && (
                          <div className="absolute left-0 top-10 z-50 w-full max-h-48 overflow-y-auto py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
                            {[
                              { value: 'current', label: '현재 쪽지함' },
                              { value: 'all', label: '전체 쪽지함' },
                              { value: 'unread', label: '안 읽은 쪽지' },
                              { value: 'starred', label: '중요 보관함' },
                              { value: 'drafts', label: '임시 보관함' },
                              ...folders.map((f) => ({
                                value: f.id,
                                label: `폴더: ${f.name}`,
                              })),
                            ].map((opt) => {
                              const nextCanTrash =
                                opt.value === 'all' ||
                                (opt.value === 'current' && activeBox === 'all');
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setAdvDraft((prev) => ({
                                      ...prev,
                                      targetBox: opt.value,
                                      includeTrash: nextCanTrash
                                        ? prev.includeTrash
                                        : false,
                                    }));
                                    setAdvSubMenu(null);
                                  }}
                                  className={cn(
                                    'w-full text-left px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-700 truncate cursor-pointer',
                                    advDraft.targetBox === opt.value
                                      ? 'text-[#148F77] font-semibold bg-teal-50/60 dark:bg-teal-950/30'
                                      : 'text-slate-700 dark:text-slate-200'
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 기간 (웹 드롭다운 통일) */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                      <label className="w-16 shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        기간
                      </label>
                      <div className="flex-1 min-w-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                        <div
                          className="relative shrink-0"
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setAdvSubMenu((m) =>
                                m === 'date' ? null : 'date'
                              )
                            }
                            className="w-full sm:w-24 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 flex items-center justify-between gap-1.5 cursor-pointer"
                          >
                            <span>
                              {advDraft.datePreset === 'all'
                                ? '전체'
                                : advDraft.datePreset === 'today'
                                  ? '오늘'
                                  : advDraft.datePreset === '7d'
                                    ? '최근 7일'
                                    : advDraft.datePreset === '30d'
                                      ? '최근 30일'
                                      : '직접 입력'}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>
                          {advSubMenu === 'date' && (
                            <div className="absolute left-0 top-10 z-50 w-32 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
                              {(
                                [
                                  { value: 'all', label: '전체' },
                                  { value: 'today', label: '오늘' },
                                  { value: '7d', label: '최근 7일' },
                                  { value: '30d', label: '최근 30일' },
                                  { value: 'custom', label: '직접 입력' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    const preset = opt.value;
                                    const toYmd = (d: Date) =>
                                      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                    const now = new Date();
                                    if (preset === 'today') {
                                      const today = toYmd(now);
                                      setAdvDraft((prev) => ({
                                        ...prev,
                                        datePreset: preset,
                                        dateFrom: today,
                                        dateTo: today,
                                      }));
                                    } else if (preset === '7d') {
                                      const from = new Date(
                                        now.getTime() - 7 * 24 * 60 * 60 * 1000
                                      );
                                      setAdvDraft((prev) => ({
                                        ...prev,
                                        datePreset: preset,
                                        dateFrom: toYmd(from),
                                        dateTo: toYmd(now),
                                      }));
                                    } else if (preset === '30d') {
                                      const from = new Date(
                                        now.getTime() - 30 * 24 * 60 * 60 * 1000
                                      );
                                      setAdvDraft((prev) => ({
                                        ...prev,
                                        datePreset: preset,
                                        dateFrom: toYmd(from),
                                        dateTo: toYmd(now),
                                      }));
                                    } else if (preset === 'all') {
                                      setAdvDraft((prev) => ({
                                        ...prev,
                                        datePreset: preset,
                                        dateFrom: '',
                                        dateTo: '',
                                      }));
                                    } else {
                                      setAdvDraft((prev) => ({
                                        ...prev,
                                        datePreset: preset,
                                      }));
                                    }
                                    setAdvSubMenu(null);
                                  }}
                                  className={cn(
                                    'w-full text-left px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer',
                                    advDraft.datePreset === opt.value
                                      ? 'text-[#148F77] font-semibold bg-teal-50/60 dark:bg-teal-950/30'
                                      : 'text-slate-700 dark:text-slate-200'
                                  )}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                          <input
                            type="date"
                            value={advDraft.dateFrom}
                            onClick={(e) => {
                              try {
                                e.currentTarget.showPicker?.();
                              } catch {
                                // ignore
                              }
                            }}
                            onChange={(e) =>
                              setAdvDraft((prev) => ({
                                ...prev,
                                datePreset: 'custom',
                                dateFrom: e.target.value,
                              }))
                            }
                            className="w-full min-w-0 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs cursor-pointer"
                          />
                          <span className="text-slate-400 text-xs shrink-0">
                            -
                          </span>
                          <input
                            type="date"
                            value={advDraft.dateTo}
                            onClick={(e) => {
                              try {
                                e.currentTarget.showPicker?.();
                              } catch {
                                // ignore
                              }
                            }}
                            onChange={(e) =>
                              setAdvDraft((prev) => ({
                                ...prev,
                                datePreset: 'custom',
                                dateTo: e.target.value,
                              }))
                            }
                            className="w-full min-w-0 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 옵션 체크박스 */}
                    <div className="flex items-center gap-5 pl-0 sm:pl-[76px] pt-0.5 text-xs text-slate-700 dark:text-slate-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={advDraft.hasAttachment}
                          onChange={(e) =>
                            setAdvDraft((prev) => ({
                              ...prev,
                              hasAttachment: e.target.checked,
                            }))
                          }
                          className="w-3.5 h-3.5 accent-[#148F77]"
                        />
                        첨부파일 있음
                      </label>
                      {(() => {
                        const canIncludeTrash =
                          advDraft.targetBox === 'all' ||
                          (advDraft.targetBox === 'current' &&
                            activeBox === 'all');
                        return (
                          <label
                            className={cn(
                              'inline-flex items-center gap-1.5',
                              canIncludeTrash
                                ? 'cursor-pointer'
                                : 'opacity-45 cursor-not-allowed'
                            )}
                            title={
                              canIncludeTrash
                                ? undefined
                                : '휴지통 포함 검색은 전체 쪽지함에서만 사용할 수 있습니다.'
                            }
                          >
                            <input
                              type="checkbox"
                              disabled={!canIncludeTrash}
                              checked={canIncludeTrash && advDraft.includeTrash}
                              onChange={(e) =>
                                setAdvDraft((prev) => ({
                                  ...prev,
                                  includeTrash: e.target.checked,
                                }))
                              }
                              className="w-3.5 h-3.5 accent-[#148F77]"
                            />
                            휴지통 포함
                          </label>
                        );
                      })()}
                    </div>

                    {/* 하단 버튼 */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setAdvDraft(DEFAULT_ADV_SEARCH);
                          setAdvApplied(DEFAULT_ADV_SEARCH);
                          setAdvOpen(false);
                        }}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        초기화
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
                      >
                        검색
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* 2행: 체크박스, 액션 버튼들, 빠른 필터 */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <label
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2"
                  title="전체 선택"
                >
                  <input
                    type="checkbox"
                    checked={
                      filteredNotes.length > 0 &&
                      filteredNotes.every((n) => selectedIds.has(n.id))
                    }
                    onChange={handleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 accent-[#148F77] cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
                    {selectedIds.size > 0 ? `${selectedIds.size}개 선택` : '전체'}
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => handleBulkSetRead(true)}
                  disabled={isReadStatusDisabled || selectedIds.size === 0}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                >
                  <MailOpen className="w-4 h-4" />
                  읽음
                </button>

                <button
                  type="button"
                  onClick={() => handleBulkSetRead(false)}
                  disabled={isReadStatusDisabled || selectedIds.size === 0}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  안읽음
                </button>

                <button
                  type="button"
                  onClick={handleBulkDelete}
                  disabled={selectedIds.size === 0}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  {activeBox === 'trash' ? '완전 삭제' : '삭제'}
                </button>

                {activeBox === 'trash' && (
                  <button
                    type="button"
                    onClick={handleBulkRestore}
                    disabled={selectedIds.size === 0}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/30 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    복원
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleBulkToggleStar}
                  disabled={selectedIds.size === 0}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                >
                  <Star className="w-4 h-4 text-amber-400" />
                  별표
                </button>

                <div ref={moveMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowMoveMenu((v) => !v)}
                    disabled={selectedIds.size === 0}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderInput className="w-4 h-4" />
                    이동
                  </button>
                  {showMoveMenu && (
                    <div className="absolute left-0 top-10 z-30 w-48 max-h-56 overflow-y-auto py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg">
                      <p className="px-3 py-1 text-xs font-semibold text-slate-400">
                        폴더로 이동
                      </p>
                      <button
                        type="button"
                        onClick={() => handleBulkMoveFolder(null)}
                        className="w-full text-left px-3 py-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        전체 쪽지함 (분류 해제)
                      </button>
                      {folders.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleBulkMoveFolder(f.id)}
                          className="w-full text-left px-3 py-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: f.color }}
                          />
                          <span className="truncate">{f.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={activeBox === 'trash' || filteredNotes.length === 0}
                  onClick={openExcelModal}
                  title={
                    activeBox === 'trash'
                      ? '휴지통에서는 엑셀 내보내기를 사용할 수 없습니다.'
                      : '기간을 선택해 엑셀(.xlsx)로 내보내기'
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#148F77]" />
                  <span className="hidden sm:inline">엑셀</span>
                </button>
              </div>

              <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 gap-1">
                {(
                  [
                    { id: 'all', label: '전체' },
                    { id: 'unread', label: '안읽음' },
                    { id: 'starred', label: '중요' },
                    { id: 'attachments', label: '첨부있음' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setQuickFilter(f.id)}
                    className={cn(
                      'h-7 px-3 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer',
                      quickFilter === f.id
                        ? 'bg-[#148F77] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 휴지통 30일 자동 삭제 안내 배너 */}
          {activeBox === 'trash' && (
            <div className="px-4 py-2.5 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-800/60 flex items-center gap-2 text-xs sm:text-sm text-amber-800 dark:text-amber-200 shrink-0">
              <Trash2 className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                휴지통으로 이동한 쪽지는 30일 후 자동으로 완전 삭제됩니다.
              </span>
            </div>
          )}

          {/* 네이버 메일 스타일 목록 리스트 */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#148F77]" />
                <span className="text-xs">쪽지를 불러오는 중...</span>
              </div>
            ) : loadError ? (
              <div className="m-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-2">
                <p className="font-semibold">데이터를 불러오지 못했습니다.</p>
                <p className="break-all opacity-90">{loadError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    void loadData();
                  }}
                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                >
                  다시 시도
                </button>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="py-24 px-4 text-center space-y-3">
                <StickyNote className="w-12 h-12 text-slate-200 dark:text-slate-800 mx-auto" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {searchQuery
                    ? '검색 결과가 없습니다.'
                    : '표시할 쪽지가 없습니다.'}
                </p>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isActive = !isComposing && activeNote?.id === note.id;
                const isChecked = selectedIds.has(note.id);
                const attList = note.attachments || [];
                const summary = stripHtml(note.content);

                return (
                  <div
                    key={note.id}
                    onClick={() => handleSelectNote(note)}
                    className={cn(
                      'px-4 sm:px-5 py-3.5 flex items-center gap-3 cursor-pointer transition-colors border-l-2',
                      isActive
                        ? 'bg-[#E6F4F1] dark:bg-teal-950/35 border-l-[#148F77]'
                        : !note.is_read
                          ? 'bg-slate-50/70 dark:bg-slate-800/30 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border-l-transparent'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 border-l-transparent'
                    )}
                  >
                    {/* 왼쪽: 체크박스, 별표, 읽음/안읽음 메일 아이콘 */}
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        onClick={(e) => toggleSelectOne(note.id, e)}
                        className="w-4 h-4 rounded border-slate-300 accent-[#148F77] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={(e) => handleToggleStar(note, e)}
                        aria-label="중요 별표 토글"
                        className="p-0.5 cursor-pointer"
                      >
                        <Star
                          className={cn(
                            'w-4 h-4 transition-colors',
                            note.is_starred
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                          )}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={isReadStatusDisabled}
                        onClick={(e) => handleToggleRead(note, e)}
                        title={
                          note.is_read ? '안읽음으로 표시' : '읽음으로 표시'
                        }
                        className="p-0.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {note.is_read ? (
                          <MailOpen className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        ) : (
                          <Mail className="w-4 h-4 text-[#148F77]" />
                        )}
                      </button>
                    </div>

                    {/* 가운데: 윗줄(제목 + 클립 아이콘) / 아랫줄(내용 일부분 말줄임) */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {note.is_draft && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-semibold shrink-0">
                            임시저장
                          </span>
                        )}
                        {note.folder && (
                          <span
                            className="px-1.5 py-0.5 rounded border text-[11px] font-semibold shrink-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                            style={
                              note.folder.color
                                ? {
                                    backgroundColor: `${note.folder.color}1a`,
                                    color: note.folder.color,
                                    borderColor: `${note.folder.color}40`,
                                  }
                                : undefined
                            }
                          >
                            {note.folder.name}
                          </span>
                        )}
                        <span
                          className={cn(
                            'text-[13px] sm:text-sm truncate min-w-0',
                            !note.is_read
                              ? 'font-bold text-slate-900 dark:text-white'
                              : 'font-medium text-slate-700 dark:text-slate-200'
                          )}
                        >
                          {renderHighlightedText(
                            note.title || '제목 없음',
                            searchQuery
                          )}
                        </span>
                        {attList.length > 0 && (
                          <Paperclip
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            aria-label={`첨부파일 ${attList.length}개`}
                          />
                        )}
                      </div>

                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500 truncate">
                        {renderHighlightedText(
                          summary || '(내용 없음)',
                          searchQuery
                        )}
                      </p>
                    </div>

                    {/* 오른쪽: 작성/수정 일시 + 구분선 + 공유 만료 배지 */}
                    <div className="flex flex-col items-end sm:flex-row sm:items-center gap-1 sm:gap-3 shrink-0">
                      <div className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        {formatListDate(
                          note.first_read_at ||
                            note.created_at ||
                            note.updated_at
                        )}
                      </div>
                      {note.active_share &&
                        new Date(note.active_share.expires_at).getTime() >
                          shareNowTick && (
                          <>
                            <span
                              aria-hidden="true"
                              className="hidden sm:block h-3.5 w-px bg-slate-200 dark:bg-slate-700"
                            />
                            {activeBox === 'shared' ? (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1',
                                  new Date(
                                    note.active_share.expires_at
                                  ).getTime() -
                                    shareNowTick <
                                    60 * 60 * 1000
                                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                    : 'bg-teal-50 dark:bg-teal-950/50 text-[#148F77] border border-teal-200/80 dark:border-teal-800'
                                )}
                              >
                                <Clock className="w-3 h-3" />
                                {formatShortExpiry(
                                  note.active_share.expires_at
                                )}{' '}
                                만료 ·{' '}
                                {formatRemainingTime(
                                  note.active_share.expires_at,
                                  shareNowTick
                                )}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-[#148F77] text-[10px] font-semibold whitespace-nowrap inline-flex items-center gap-0.5">
                                <Share2 className="w-2.5 h-2.5" />
                                공유중
                              </span>
                            )}
                          </>
                        )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
        )}

        {/* 우측 열람 / 작성 영역 (전체 너비) */}
        {readerOpen && (
          <main
            className={cn(
              'flex-1 min-w-0 min-h-0 flex-col bg-white dark:bg-slate-950 overflow-y-auto',
              mobileView === 'list' ? 'hidden md:flex' : 'flex'
            )}
          >
            {isComposing ? (
              /* 네이버 메일 스타일 전체 너비 작성 / 수정 에디터 */
              <div className="flex-1 flex flex-col px-4 sm:px-8 py-5 w-full">
                {/* 1행: 제목 + 임시 보관함 바로가기 버튼 */}
                <div className="flex items-center justify-between gap-3 pb-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                      {editingNoteId && !isNewComposeSession ? '쪽지 수정' : '쪽지 쓰기'}
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        guardUnsavedCompose(() => {
                          setActiveBox('drafts');
                          setQuickFilter('all');
                          setSelectedIds(new Set());
                          setIsComposing(false);
                          setReaderOpen(false);
                          setActiveNoteId(null);
                          setMobileView('list');
                          router.replace('/notes?box=drafts', {
                            scroll: false,
                          });
                        })
                      }
                      className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>임시 보관함 쪽지</span>
                      <span className="font-bold text-[#148F77] tabular-nums">
                        {counts.drafts}
                      </span>
                    </button>
                  </div>
                </div>

                {/* 2행: 네이버 메일 스타일 액션 툴바 (취소를 왼쪽에 구분 배치) */}
                <div className="mt-0.5 flex items-center gap-2.5 pb-4 border-b border-slate-200 dark:border-slate-800 flex-wrap">
                  <button
                    type="button"
                    onClick={() => guardUnsavedCompose(handleCloseReader, true)}
                    className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    취소
                  </button>

                  <span className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveNote(false, false)}
                    className="h-10 px-5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    저장(보내기)
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveNote(true, false)}
                    className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    임시저장
                  </button>
                  {autoSavedAt && (
                    <span className="ml-1 text-xs text-slate-400 tabular-nums">
                      {autoSavedAt}
                    </span>
                  )}
                </div>

                {editorError && (
                  <div className="mt-3 px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
                    {editorError}
                  </div>
                )}

                {/* 입력 폼 행 (네이버 메일 스타일 라벨 + 넓은 입력 영역) */}
                <div className="mt-4 space-y-3 flex-1 flex flex-col">
                  {/* 폴더 행 */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="w-24 shrink-0 text-sm font-semibold text-slate-700 dark:text-slate-300">
                      폴더
                    </label>
                    <WebSelect
                      ariaLabel="폴더 선택"
                      value={draftFolderId}
                      onChange={setDraftFolderId}
                      className="sm:w-64"
                      options={[
                        { value: '', label: '전체 쪽지함 (분류 없음)' },
                        ...folders.map((f) => ({
                          value: f.id,
                          label: f.name,
                          color: f.color,
                        })),
                      ]}
                    />
                  </div>

                  {/* 제목 + 중요 행 */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="w-24 shrink-0 text-sm font-semibold text-slate-700 dark:text-slate-300">
                      제목
                    </label>
                    <div className="flex-1 flex items-center gap-2.5">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        placeholder="제목을 입력하세요..."
                        className="flex-1 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#148F77]/30 focus:border-[#148F77]"
                      />
                      <button
                        type="button"
                        onClick={() => setDraftStarred((v) => !v)}
                        title="중요 쪽지 표시"
                        className={cn(
                          'h-10 px-3.5 rounded-lg border flex items-center gap-1.5 text-sm font-medium cursor-pointer shrink-0 transition-colors',
                          draftStarred
                            ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                        )}
                      >
                        <Star
                          className={cn(
                            'w-4 h-4',
                            draftStarred
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-400'
                          )}
                        />
                        <span>중요</span>
                      </button>
                    </div>
                  </div>

                  {/* 파일첨부 행 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                    <label className="w-24 shrink-0 text-sm font-semibold text-slate-700 dark:text-slate-300 sm:pt-2">
                      파일첨부
                    </label>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          내 PC에서 파일 선택
                        </button>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {existingAttachments.length + queuedFiles.length} /{' '}
                          {MAX_ATTACHMENTS_PER_NOTE}개 · 파일당 최대 50MB
                        </span>
                      </div>

                      <div
                        onDragEnter={(e) => {
                          e.preventDefault();
                          dragCounterRef.current += 1;
                          setIsDragging(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                        }}
                        onDragLeave={() => {
                          dragCounterRef.current -= 1;
                          if (dragCounterRef.current <= 0) {
                            dragCounterRef.current = 0;
                            setIsDragging(false);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          dragCounterRef.current = 0;
                          setIsDragging(false);
                          if (e.dataTransfer.files) {
                            addFilesToQueue(e.dataTransfer.files);
                          }
                        }}
                        className={cn(
                          'relative rounded-xl border-2 border-dashed transition-colors overflow-hidden',
                          existingAttachments.length === 0 &&
                            queuedFiles.length === 0 &&
                            'px-4 py-4 text-center',
                          isDragging
                            ? 'border-[#148F77] bg-emerald-50/90 dark:bg-emerald-950/50'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50'
                        )}
                      >
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files) addFilesToQueue(e.target.files);
                            e.target.value = '';
                          }}
                        />

                        {isDragging && (
                          <div className="pointer-events-none absolute inset-0 z-20 bg-emerald-50/95 dark:bg-emerald-950/90 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#148F77]">
                            <UploadCloud className="w-5 h-5 text-[#148F77]" />
                            <span>여기에 파일을 드래그 앤 드롭하세요</span>
                          </div>
                        )}

                        {existingAttachments.length === 0 &&
                        queuedFiles.length === 0 ? (
                          <div className="flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            <UploadCloud className="w-4 h-4 text-[#148F77]" />
                            <span>여기에 파일을 마우스로 끌어 오세요</span>
                          </div>
                        ) : (
                          <div>
                            {/* 2개 초과 시 내부 스크롤 처리 */}
                            <div className="max-h-[112px] overflow-y-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                                  <tr>
                                    <th className="py-1.5 px-3 font-semibold">
                                      파일명
                                    </th>
                                    <th className="py-1.5 px-3 font-semibold w-24 whitespace-nowrap">
                                      크기
                                    </th>
                                    <th className="py-1.5 px-3 font-semibold w-24 whitespace-nowrap hidden sm:table-cell">
                                      상태
                                    </th>
                                    <th className="py-1.5 px-3 font-semibold w-12 text-right">
                                      삭제
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-slate-900/60">
                                  {existingAttachments.map((att) => (
                                    <tr key={att.id}>
                                      <td className="py-1.5 px-3">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                          <span className="truncate max-w-[200px] sm:max-w-[360px] text-slate-800 dark:text-slate-200 font-medium">
                                            {att.file_name}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="py-1.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                                        {formatBytes(att.file_size)}
                                      </td>
                                      <td className="py-1.5 px-3 text-slate-400 whitespace-nowrap hidden sm:table-cell">
                                        첨부됨
                                      </td>
                                      <td className="py-1.5 px-3 text-right">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void handleRemoveExistingAttachment(
                                              att
                                            );
                                          }}
                                          aria-label={`${att.file_name} 삭제`}
                                          className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                  {queuedFiles.map((file, idx) => (
                                    <tr key={`${file.name}-${idx}`}>
                                      <td className="py-1.5 px-3">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Paperclip className="w-3.5 h-3.5 text-[#148F77] shrink-0" />
                                          <span className="truncate max-w-[200px] sm:max-w-[360px] text-slate-800 dark:text-slate-200 font-medium">
                                            {file.name}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="py-1.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                                        {formatBytes(file.size)}
                                      </td>
                                      <td className="py-1.5 px-3 text-[#148F77] font-medium whitespace-nowrap hidden sm:table-cell">
                                        대기 중
                                      </td>
                                      <td className="py-1.5 px-3 text-right">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setQueuedFiles((prev) =>
                                              prev.filter((_, i) => i !== idx)
                                            );
                                          }}
                                          aria-label={`${file.name} 삭제`}
                                          className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 네이버 메일 스타일 리치 텍스트 본문 에디터 */}
                  <RichNoteEditor
                    key={editingNoteId || 'new-note'}
                    value={draftContent}
                    onChange={setDraftContent}
                  />
                </div>
              </div>
            ) : saveDone ? (
              /* 네이버 메일 스타일 저장 완료 화면 */
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-16 h-16 rounded-full bg-[#148F77]/12 flex items-center justify-center mb-4">
                  <CheckCircle2
                    className="w-8 h-8 text-[#148F77]"
                    strokeWidth={2}
                  />
                </div>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  쪽지를 성공적으로 저장했습니다.
                </p>
                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCloseReader}
                    className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    쪽지 목록
                  </button>
                  <button
                    type="button"
                    onClick={startNewCompose}
                    className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    쪽지 쓰기
                  </button>
                </div>
              </div>
            ) : activeNote ? (
              /* 네이버 메일 스타일 전체 너비 쪽지 열람 뷰 */
              <div className="print-only-area flex-1 px-4 sm:px-8 py-5 w-full">
                {/* 상단 액션 바 */}
                <div className="no-print flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleCloseReader}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      목록으로
                    </button>
                    <span className="text-xs sm:text-sm text-slate-400 hidden sm:inline">
                      {activeBoxLabel} &gt;{' '}
                      {activeNote.folder?.name || '미분류'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={isReadStatusDisabled}
                      onClick={async () => {
                        await handleToggleRead(activeNote);
                        if (activeNote.is_read) handleCloseReader();
                      }}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
                    >
                      <Mail className="w-4 h-4" />
                      안읽음으로 표시
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStar(activeNote)}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Star
                        className={cn(
                          'w-4 h-4',
                          activeNote.is_starred
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-400'
                        )}
                      />
                      중요 표시
                    </button>

                    <div ref={readerMoveMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setShowReaderMoveMenu((v) => !v)}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderInput className="w-4 h-4" />
                        폴더 이동
                      </button>
                      {showReaderMoveMenu && (
                        <div className="absolute right-0 top-10 z-30 w-48 max-h-56 overflow-y-auto py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg">
                          <button
                            type="button"
                            onClick={() =>
                              handleMoveSingleFolder(activeNote, null)
                            }
                            className="w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            전체 쪽지함 (미분류)
                          </button>
                          {folders.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() =>
                                handleMoveSingleFolder(activeNote, f.id)
                              }
                              className="w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: f.color }}
                              />
                              <span className="truncate">{f.name}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {activeNote.is_deleted && (
                      <button
                        type="button"
                        onClick={() => handleRestoreSingleNote(activeNote)}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/30 flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        복원
                      </button>
                    )}

                    {!activeNote.is_deleted && (
                      <button
                        type="button"
                        onClick={() => void openShareModal(activeNote)}
                        className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/30 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        공유 링크
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => startDuplicateNote(activeNote)}
                      title="이 쪽지를 양식처럼 복제해 새 쪽지 쓰기"
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <CopyPlus className="w-4 h-4" />
                      복제
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditNote(activeNote)}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSingleNote(activeNote)}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      {activeNote.is_deleted ? '완전 삭제' : '삭제'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const plainBody = isHtmlContent(activeNote.content)
                          ? stripHtml(activeNote.content)
                          : activeNote.content;
                        const textToCopy = activeNote.title
                          ? `${activeNote.title}\n\n${plainBody}`
                          : plainBody;
                        try {
                          await navigator.clipboard.writeText(textToCopy);
                          setNoteCopied(true);
                          setTimeout(() => setNoteCopied(false), 2000);
                        } catch {
                          // ignore clipboard errors
                        }
                      }}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      {noteCopied ? (
                        <>
                          <Check className="w-4 h-4 text-[#148F77]" />
                          <span className="text-[#148F77]">복사됨</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          본문 복사
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintPreviewOpen(true)}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      인쇄
                    </button>
                  </div>
                </div>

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
                        activeNote.folder?.color
                          ? {
                              backgroundColor: `${activeNote.folder.color}1a`,
                              color: activeNote.folder.color,
                              borderColor: `${activeNote.folder.color}55`,
                            }
                          : undefined
                      }
                    >
                      {activeNote.folder?.name || '전체 쪽지함'}
                    </span>
                  </div>
                )}

                {/* 제목 & 메타 정보 */}
                <div className="pt-5 pb-4 print:pt-0 print:pb-3 border-b border-slate-100 dark:border-slate-800/80 print:border-b print:border-slate-200">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-xl sm:text-2xl print:text-[13px] print:leading-snug font-bold text-slate-900 dark:text-slate-100 print:text-slate-900 break-words">
                      {activeNote.title || '제목 없음'}
                    </h1>
                    {activeNote.is_starred && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs print:text-[9px] font-semibold bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300">
                        <Star className="w-3.5 h-3.5 print:w-2.5 print:h-2.5 fill-amber-400 text-amber-400" />
                        중요
                      </span>
                    )}
                  </div>

                  <div
                    className={cn(
                      'mt-2.5 print:mt-1.5 flex flex-wrap items-center gap-x-2.5 print:gap-x-1.5 gap-y-1 text-xs print:text-[10.5px] text-slate-500 dark:text-slate-400 print:text-slate-600',
                      !printIncludeMeta && 'print:hidden'
                    )}
                  >
                    <span>
                      작성: {formatFullDate(activeNote.created_at)}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">
                      |
                    </span>
                    <span>
                      수정: {formatFullDate(activeNote.updated_at)}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">
                      |
                    </span>
                    <span>
                      폴더: {activeNote.folder?.name || '전체 쪽지함'}
                    </span>
                  </div>
                </div>

                {/* 첨부파일 카드 (화면용 상단 배치, 인쇄 시에는 본문 맨 아래에 출력) */}
                {activeNote.attachments && activeNote.attachments.length > 0 && (
                  <div className="print:hidden mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden">
                    <div className="px-4 py-2.5 print:px-2.5 print:py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs print:text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                      <span>
                        첨부파일 {activeNote.attachments.length}개 (
                        {formatBytes(
                          activeNote.attachments.reduce(
                            (acc, a) => acc + Number(a.file_size || 0),
                            0
                          )
                        )}
                        )
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {activeNote.attachments.map((att) => {
                        const isImg = isImageMime(att.mime_type, att.file_name);
                        const isZip = /\.(zip|rar|7z|tar|gz)$/i.test(
                          att.file_name
                        );
                        return (
                          <div
                            key={att.id}
                            className="px-4 py-2.5 print:px-2.5 print:py-1.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900/40"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isImg ? (
                                <ImageIcon className="w-4 h-4 print:w-3.5 print:h-3.5 text-emerald-600 shrink-0" />
                              ) : isZip ? (
                                <FileArchive className="w-4 h-4 print:w-3.5 print:h-3.5 text-amber-600 shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 print:w-3.5 print:h-3.5 text-rose-500 shrink-0" />
                              )}
                              <span className="text-xs sm:text-sm print:text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                                {att.file_name}
                              </span>
                              <span className="text-xs print:text-[10px] text-slate-400 shrink-0">
                                ({formatBytes(att.file_size)})
                              </span>
                            </div>
                            <div className="no-print flex items-center gap-1.5 shrink-0">
                              {isImg && (
                                <button
                                  type="button"
                                  onClick={() => handlePreviewImage(att)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  미리보기
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => handleDownloadAttachment(att, e)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                다운로드
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 첨부 파일함에서 삭제된 파일 이력 */}
                {!activeNote.is_deleted &&
                  activeNote.deleted_attachment_logs &&
                  activeNote.deleted_attachment_logs.length > 0 && (
                    <div className="no-print mt-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/25 px-4 py-3 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                        <Trash2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>첨부 파일함에서 삭제된 파일 기록</span>
                      </div>
                      <ul className="space-y-1 text-xs text-amber-900/85 dark:text-amber-100/85">
                        {activeNote.deleted_attachment_logs.map((log) => (
                          <li key={log.id} className="leading-relaxed">
                            <span className="font-semibold">
                              {formatDeletedLogDateTime(log.deleted_at)}
                            </span>
                            에 첨부 파일함에서{' '}
                            <span className="font-semibold break-all">
                              &apos;{log.file_name}&apos;
                            </span>
                            {log.file_size > 0
                              ? ` (${formatBytes(log.file_size)})`
                              : ''}
                            을(를) 삭제했습니다.
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* 본문 */}
                {activeNote.content ? (
                  isHtmlContent(activeNote.content) ? (
                    <div
                      onClick={(e) => {
                        const anchor = (e.target as HTMLElement).closest('a');
                        const href = anchor?.getAttribute('href');
                        if (anchor && href) {
                          e.preventDefault();
                          setExternalLinkConfirmHref(href);
                        }
                      }}
                      className="mt-6 print:mt-3 text-[14px] leading-relaxed text-slate-800 dark:text-slate-200 print:text-slate-900 break-words [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_a]:cursor-pointer [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-2 [&_table]:border-collapse [&_table]:max-w-full [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeHtml(activeNote.content),
                      }}
                    />
                  ) : (
                    <div className="mt-6 print:mt-3 text-[14px] leading-relaxed text-slate-800 dark:text-slate-200 print:text-slate-900 whitespace-pre-wrap break-words">
                      {activeNote.content}
                    </div>
                  )
                ) : (
                  <div className="mt-6 text-sm sm:text-[15px] text-slate-400 italic">
                    (본문 내용이 없습니다.)
                  </div>
                )}

                {/* 인쇄 전용 하단 첨부파일 요약 (구분선 아래 줄글) */}
                {printIncludeAttachments &&
                  activeNote.attachments &&
                  activeNote.attachments.length > 0 && (
                    <div className="hidden print:block mt-5 pt-2.5 border-t border-slate-200 break-inside-avoid">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 shrink-0">
                          <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                          첨부파일 ({activeNote.attachments.length}):
                        </span>
                        {activeNote.attachments.map((att, idx) => (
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
              </div>
            ) : (
              /* 빈 상태 */
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <StickyNote className="w-12 h-12 text-slate-200 dark:text-slate-800 mb-3" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  쪽지를 선택하거나 새 쪽지를 작성하세요.
                </p>
              </div>
            )}
          </main>
        )}
      </div>

      {/* 내 폴더 관리 모달 */}
      <FolderManageModal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        folders={folders}
        folderCounts={counts.folderTotals || counts.folders}
        onCreateFolder={handleCreateFolder}
        onUpdateFolder={handleUpdateFolder}
        onDeleteFolder={handleDeleteFolder}
        onReorderFolders={handleReorderFolders}
      />

      {/* 작성 중 이탈 확인 팝업 모달 */}
      {pendingAction && (
        <div
          onClick={() => setPendingAction(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                작성 중인 쪽지가 사라집니다
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                저장하지 않고 다른 화면으로 이동하면 현재 작성 중인 내용이 모두
                사라집니다. 이동하시겠습니까?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={async () => {
                  const act = pendingAction;
                  setPendingAction(null);
                  const autoId = autoSavedNoteIdRef.current;
                  autoSavedNoteIdRef.current = null;
                  try {
                    localStorage.removeItem('web-note-autosave-backup-v1');
                  } catch {
                    // ignore
                  }
                  if (autoId) {
                    await supabase.from('notes').delete().eq('id', autoId);
                    await loadData();
                  }
                  setDraftTitle('');
                  setDraftContent('');
                  setQueuedFiles([]);
                  setAutoSavedAt(null);
                  setIsComposing(false);
                  act();
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 첨부파일 업로드 진행 모달 */}
      {uploadItems.length > 0 &&
        (() => {
          const totalBytes = uploadItems.reduce((acc, f) => acc + f.size, 0);
          const loadedBytes = uploadItems.reduce((acc, f) => acc + f.loaded, 0);
          const doneCount = uploadItems.filter(
            (f) => f.status === 'done'
          ).length;
          const totalPercent =
            totalBytes > 0
              ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
              : 100;

          return (
            <div
              className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  첨부파일 업로드
                </h3>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>
                      <strong className="text-[#148F77]">{doneCount}개</strong>{' '}
                      / {uploadItems.length}개 ({formatBytes(loadedBytes)} /{' '}
                      {formatBytes(totalBytes)})
                    </span>
                    <span className="font-bold text-[#148F77]">
                      {totalPercent}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#148F77] rounded-full transition-all duration-150"
                      style={{ width: `${totalPercent}%` }}
                    />
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2 px-3 font-semibold">파일명</th>
                        <th className="py-2 px-3 font-semibold w-24">
                          전송상태
                        </th>
                        <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">
                          전송량
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {uploadItems.map((item, idx) => {
                        const filePct =
                          item.size > 0
                            ? Math.min(
                                100,
                                Math.round((item.loaded / item.size) * 100)
                              )
                            : 100;
                        return (
                          <tr key={`${item.name}-${idx}`}>
                            <td className="py-2 px-3 truncate max-w-[160px] text-slate-800 dark:text-slate-200 font-medium">
                              {item.name}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap tabular-nums">
                              {item.status === 'done' ? (
                                <span className="text-[#148F77] font-semibold">
                                  완료 (100%)
                                </span>
                              ) : item.status === 'uploading' ? (
                                <span className="text-blue-600 font-semibold">
                                  {filePct}%
                                </span>
                              ) : (
                                <span className="text-slate-400">대기</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
                              {formatBytes(item.loaded)} /{' '}
                              {formatBytes(item.size)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => uploadAbortRef.current?.abort()}
                    className="h-9 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    취소
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* 이미지 미리보기 모달 */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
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

      {/* 키보드 단축키 안내 모달 */}
      {shortcutsModalOpen && (
        <div
          onClick={() => setShortcutsModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center">
                  <Keyboard className="w-4.5 h-4.5" />
                </div>
                <h2
                  id="shortcuts-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  키보드 단축키
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 text-sm">
              {[
                { keys: 'Ctrl / Cmd + K 또는 /', desc: '상단 검색창 포커스' },
                { keys: '↑ / ↓ 또는 j / k', desc: '이전 / 다음 쪽지 이동' },
                { keys: 'c', desc: '새 쪽지 쓰기 열기' },
                { keys: 'Ctrl / Cmd + Enter', desc: '에디터 작성 중 즉시 저장' },
                { keys: '?', desc: '단축키 목록 모달 열기' },
                { keys: 'Esc', desc: '열린 모달 닫기 / 목록으로 복귀' },
              ].map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                >
                  <span className="text-slate-700 dark:text-slate-200">
                    {item.desc}
                  </span>
                  <kbd className="px-2 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#148F77] shrink-0">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>

            <div className="flex justify-end px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-sm font-semibold transition cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 외부 공유 임시 링크 발급 / 관리 모달 */}
      {shareModalOpen && activeNote && (
        <div
          onClick={() => setShareModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center">
                  <Share2 className="w-4.5 h-4.5" />
                </div>
                <h2
                  id="share-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {activeShare ? '공유 링크 관리' : '외부 공유 링크 발급'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
              <div className="p-3 rounded-xl bg-teal-50/60 dark:bg-teal-950/25 border border-teal-200/70 dark:border-teal-800/60 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                <p>로그인 없이도 쪽지를 열람할 수 있는 읽기 전용 링크입니다.</p>
                <p className="font-semibold text-[#148F77]">
                  공유 링크 기한은 생성 시점 기준 최대 30일까지 설정할 수
                  있습니다.
                </p>
              </div>

              {shareError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {shareError}
                </div>
              )}

              {shareLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#148F77]" />
                  <span>공유 링크 처리 중...</span>
                </div>
              ) : activeShare ? (
                <div className="space-y-4">
                  {/* 1. 현재 공유 상태 요약 */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full',
                          new Date(activeShare.expires_at).getTime() -
                            shareNowTick <
                            60 * 60 * 1000
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-teal-100/80 dark:bg-teal-950/60 text-[#148F77]'
                        )}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {formatRemainingTime(
                          activeShare.expires_at,
                          shareNowTick
                        )}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        만료: {formatNumericDateTime(activeShare.expires_at)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                      생성 일시: {formatNumericDateTime(activeShare.created_at)}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/s/${activeShare.token}`
                            : `/s/${activeShare.token}`
                        }
                        onClick={(e) => (e.target as HTMLInputElement).select()}
                        className="flex-1 min-w-0 h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="h-9 px-3 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs font-semibold flex items-center gap-1 shrink-0 transition cursor-pointer"
                      >
                        {shareCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            복사됨
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            복사
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 2. 기간 연장 / 재설정 */}
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      만료 기한 변경 (현재 기준 최대 30일)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: '1d', label: '1일(24시간)' },
                          { id: '7d', label: '7일' },
                          { id: '14d', label: '14일' },
                          { id: '30d', label: '30일' },
                          { id: 'custom', label: '직접 선택' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSharePreset(opt.id);
                            setShareError(null);
                          }}
                          className={cn(
                            'h-8 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer',
                            sharePreset === opt.id
                              ? 'bg-[#148F77] border-[#148F77] text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {sharePreset === 'custom' && (
                      <input
                        type="datetime-local"
                        value={shareCustomDate}
                        min={toDatetimeLocalValue(new Date(shareNowTick + 60000))}
                        max={toDatetimeLocalValue(
                          new Date(shareNowTick + MAX_SHARE_MS)
                        )}
                        onChange={(e) => {
                          setShareCustomDate(e.target.value);
                          setShareError(null);
                        }}
                        className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#148F77]"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => void handleUpdateShareExpiry()}
                      className="w-full h-9 rounded-lg border border-[#148F77] text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/30 text-xs font-semibold transition cursor-pointer"
                    >
                      기한 변경 적용
                    </button>
                  </div>

                  {/* 3. 링크 재발급 & 4. 당장 공유 중지 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRegenerateShareToken()}
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      새 링크로 재발급
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteShareLink()}
                      className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      즉시 공유 중지
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      만료 기간 선택
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: '1d', label: '1일(24시간)' },
                          { id: '7d', label: '7일' },
                          { id: '14d', label: '14일' },
                          { id: '30d', label: '30일' },
                          { id: 'custom', label: '직접 선택' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSharePreset(opt.id);
                            setShareError(null);
                          }}
                          className={cn(
                            'h-8 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer',
                            sharePreset === opt.id
                              ? 'bg-[#148F77] border-[#148F77] text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {sharePreset === 'custom' && (
                      <input
                        type="datetime-local"
                        value={shareCustomDate}
                        min={toDatetimeLocalValue(new Date(shareNowTick + 60000))}
                        max={toDatetimeLocalValue(
                          new Date(shareNowTick + MAX_SHARE_MS)
                        )}
                        onChange={(e) => {
                          setShareCustomDate(e.target.value);
                          setShareError(null);
                        }}
                        className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#148F77]"
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCreateShareLink()}
                    className="w-full h-10 rounded-xl bg-[#148F77] hover:bg-[#0D9488] text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Link2 className="w-4 h-4" />
                    공유 링크 발급
                  </button>
                </div>
              )}
            </div>

            <div className="flex justify-end px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 엑셀(.xlsx) 내보내기 모달 */}
      {excelModalOpen && (
        <div
          onClick={() => {
            if (!excelExporting) setExcelModalOpen(false);
          }}
          className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="excel-modal-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center">
                  <FileSpreadsheet className="w-4.5 h-4.5" />
                </div>
                <h2
                  id="excel-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  엑셀(.xlsx) 내보내기
                </h2>
              </div>
              <button
                type="button"
                disabled={excelExporting}
                onClick={() => setExcelModalOpen(false)}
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
                    onClick={() => setExcelOnlySelected(true)}
                    className={cn(
                      'flex-1 h-8 rounded-lg border font-medium transition cursor-pointer',
                      excelOnlySelected
                        ? 'bg-[#148F77] border-[#148F77] text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    선택한 쪽지만 ({selectedIds.size}건)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExcelOnlySelected(false)}
                    className={cn(
                      'flex-1 h-8 rounded-lg border font-medium transition cursor-pointer',
                      !excelOnlySelected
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
                      disabled={excelExporting}
                      onClick={() => setExcelDatePreset(opt.id)}
                      className={cn(
                        'h-8 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer',
                        excelDatePreset === opt.id
                          ? 'bg-[#148F77] border-[#148F77] text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {excelDatePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        시작일
                      </label>
                      <input
                        type="date"
                        value={excelDateFrom}
                        onChange={(e) => setExcelDateFrom(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        종료일
                      </label>
                      <input
                        type="date"
                        value={excelDateTo}
                        onChange={(e) => setExcelDateTo(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 건수 및 예상 용량 */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  추출 대상:{' '}
                  <strong className="text-[#148F77] text-sm">
                    {excelTargets.length}건
                  </strong>
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  예상 용량: ~{formatBytes(excelEstimatedBytes)}
                </span>
              </div>

              {/* 진행률 바 */}
              {excelExporting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      엑셀 파일 생성 중...
                    </span>
                    <span className="font-bold text-[#148F77] tabular-nums">
                      {excelProgress}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#148F77] rounded-full transition-all duration-150"
                      style={{ width: `${excelProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={excelExporting}
                onClick={() => setExcelModalOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={excelExporting || excelTargets.length === 0}
                onClick={() => void handleExportExcel()}
                className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                {excelExporting ? (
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

      {/* 인쇄 미리보기 모달 */}
      {printPreviewOpen && activeNote && (
        <div
          onClick={() => setPrintPreviewOpen(false)}
          className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-preview-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* 모달 상단 헤더 */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center shrink-0">
                  <Printer className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="print-preview-title"
                    className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    인쇄 미리보기
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    {activeNote.title || '제목 없음'}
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

            {/* 중앙 A4 미리보기 용지 */}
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
                        activeNote.folder?.color
                          ? {
                              backgroundColor: `${activeNote.folder.color}1a`,
                              color: activeNote.folder.color,
                              borderColor: `${activeNote.folder.color}55`,
                            }
                          : undefined
                      }
                    >
                      {activeNote.folder?.name || '전체 쪽지함'}
                    </span>
                  </div>
                )}

                <div className="pb-3 border-b border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[13px] font-bold text-slate-900 break-words">
                      {activeNote.title || '제목 없음'}
                    </h3>
                    {activeNote.is_starred && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-amber-50 border border-amber-200 text-amber-700">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        중요
                      </span>
                    )}
                  </div>

                  {printIncludeMeta && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                      <span>작성: {formatFullDate(activeNote.created_at)}</span>
                      <span className="text-slate-300">|</span>
                      <span>수정: {formatFullDate(activeNote.updated_at)}</span>
                      <span className="text-slate-300">|</span>
                      <span>
                        폴더: {activeNote.folder?.name || '전체 쪽지함'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-1">
                  {activeNote.content ? (
                    isHtmlContent(activeNote.content) ? (
                      <div
                        className="text-[14px] leading-relaxed text-slate-800 break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-md [&_img]:my-2 [&_table]:border-collapse [&_table]:max-w-full [&_table]:my-2 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeHtml(activeNote.content),
                        }}
                      />
                    ) : (
                      <div className="text-[14px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                        {activeNote.content}
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      (본문 내용이 없습니다.)
                    </p>
                  )}
                </div>

                {printIncludeAttachments &&
                  activeNote.attachments &&
                  activeNote.attachments.length > 0 && (
                    <div className="mt-4 pt-2.5 border-t border-slate-200">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 shrink-0">
                          <Paperclip className="w-3 h-3 text-slate-500" />
                          첨부파일 ({activeNote.attachments.length}):
                        </span>
                        {activeNote.attachments.map((att, idx) => (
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

            {/* 하단 옵션 체크박스 & 인쇄/취소 버튼 */}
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
    </AppShell>
  );
}
