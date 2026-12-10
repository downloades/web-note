'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Settings,
  User,
  Database,
  Monitor,
  Download,
  Trash2,
  ExternalLink,
  Check,
  Loader2,
  Info,
  Eye,
  EyeOff,
  Bell,
  BellOff,
  Copy,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Folder, NoteWithDetails } from '@/types/database';
import {
  cn,
  formatBytes,
  formatErrorMessage,
  STORAGE_LIMIT_BYTES,
} from '@/lib/utils';
import { fetchWorkspaceSnapshot } from '@/lib/workspaceData';
import { AppShell, type SidebarCounts } from '@/components/AppShell';
import { FolderManageModal } from '@/components/FolderManageModal';
import { WebSelect } from '@/components/WebSelect';
import { usePreferences } from '@/components/PreferencesProvider';
import { useDialog } from '@/components/DialogProvider';

interface SettingsWorkspaceProps {
  userId: string;
  userEmail: string;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function SettingsWorkspace({
  userId,
  userEmail,
}: SettingsWorkspaceProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { showConfirm } = useDialog();
  const {
    preferences,
    updatePreferences,
    canInstallPwa,
    isStandalone,
    promptInstallPwa,
  } = usePreferences();

  const [folders, setFolders] = useState<Folder[]>([]);
  const [notes, setNotes] = useState<NoteWithDetails[]>([]);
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
  const [folderModalOpen, setFolderModalOpen] = useState(false);

  // 비밀번호 변경 폼 상태
  const [showPwForm, setShowPwForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMessage, setPwMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [pwaGuideOpen, setPwaGuideOpen] = useState(false);
  const [bgGuideOpen, setBgGuideOpen] = useState(false);
  const [copiedSchemeUrl, setCopiedSchemeUrl] = useState<string | null>(null);

  // Web Push 알림 구독 상태
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      return;
    }
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setPushSupported(true);
        setPushSubscribed(Boolean(sub));
      })
      .catch(() => {
        // ignore sw errors
      });
  }, []);

  const handleTogglePush = async () => {
    if (!pushSupported || pushBusy) return;
    setPushBusy(true);
    setPushMsg(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        });
        setPushSubscribed(false);
        setPushMsg('이 기기의 푸시 알림이 해제되었습니다.');
      } else {
        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapidKey) {
          setPushMsg(
            'NEXT_PUBLIC_VAPID_PUBLIC_KEY 환경변수가 설정되지 않았습니다.'
          );
          return;
        }
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setPushMsg(
            '브라우저 알림 권한이 차단되어 있습니다. 사이트 설정에서 알림을 허용해 주세요.'
          );
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
        const json = sub.toJSON();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: json.keys,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errData.error || '구독 저장에 실패했습니다.');
        }
        setPushSubscribed(true);
        setPushMsg('이 기기에서 푸시 알림을 받을 수 있도록 설정되었습니다.');
      }
    } catch (err) {
      setPushMsg(formatErrorMessage(err));
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    if (!pushSubscribed || pushBusy) return;
    setPushBusy(true);
    setPushMsg(null);
    try {
      const res = await fetch('/api/push/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Web Note 테스트 알림',
          body: 'PC 및 모바일 푸시 알림이 정상 동작하고 있습니다.',
          url: '/notes',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: number;
        configured?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || '테스트 알림 발송에 실패했습니다.');
      }
      if (data.configured === false) {
        setPushMsg('서버 VAPID 환경변수가 설정되지 않았습니다.');
      } else {
        setPushMsg(`테스트 알림을 발송했습니다. (수신 기기 ${data.sent ?? 0}대)`);
      }
    } catch (err) {
      setPushMsg(formatErrorMessage(err));
    } finally {
      setPushBusy(false);
    }
  };

  const loadData = useCallback(async () => {
    try {
      const snap = await fetchWorkspaceSnapshot(supabase, userId);
      setFolders(snap.folders);
      setNotes(snap.notes);
      setCounts(snap.counts);
      setStorageUsedBytes(snap.storageUsedBytes);
    } catch (err) {
      const msg = formatErrorMessage(err);
      console.error('Failed to load settings snapshot:', msg, err);
      setActionMsg(`데이터를 불러오지 못했습니다: ${msg}`);
    }
  }, [supabase, userId]);

  useEffect(() => {
    document.title = '시스템 설정 : Web Note';
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const storagePercent = Math.min(
    100,
    (storageUsedBytes / STORAGE_LIMIT_BYTES) * 100
  );

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);

    if (newPassword.length < 6) {
      setPwMessage({
        type: 'err',
        text: '비밀번호는 최소 6자 이상이어야 합니다.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({
        type: 'err',
        text: '비밀번호 확인이 일치하지 않습니다.',
      });
      return;
    }

    setPwBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;
      setPwMessage({ type: 'ok', text: '비밀번호가 성공적으로 변경되었습니다.' });
      setNewPassword('');
      setConfirmPassword('');
      setShowPwForm(false);
    } catch (err) {
      setPwMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : '비밀번호 변경에 실패했습니다.',
      });
    } finally {
      setPwBusy(false);
    }
  };

  const handleSignOutAll = async () => {
    const confirmed = await showConfirm({
      title: '모든 기기에서 로그아웃',
      message: '현재 기기를 포함한 모든 기기에서 로그아웃할까요?',
      confirmLabel: '로그아웃',
      danger: true,
    });
    if (!confirmed) return;
    await supabase.auth.signOut({ scope: 'global' });
    router.replace('/login');
    router.refresh();
  };

  const handleJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      ownerEmail: userEmail,
      folders,
      notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `web-note-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleClearDrafts = async () => {
    const draftNotes = notes.filter((n) => n.is_draft);
    if (draftNotes.length === 0) {
      setActionMsg('임시보관함이 이미 비어 있습니다.');
      return;
    }
    const confirmed = await showConfirm({
      title: '임시보관함 비우기',
      message: `임시보관함의 ${draftNotes.length}개 쪽지를 영구 삭제할까요?`,
      confirmLabel: '비우기',
      danger: true,
    });
    if (!confirmed) return;

    for (const draft of draftNotes) {
      for (const att of draft.attachments || []) {
        await supabase.storage.from('attachments').remove([att.file_path]);
      }
    }

    const ids = draftNotes.map((d) => d.id);
    await supabase.from('notes').delete().in('id', ids);
    setActionMsg(`임시보관함 ${draftNotes.length}개 항목을 비웠습니다.`);
    await loadData();
  };

  const handleInstallPwa = async () => {
    if (canInstallPwa) {
      const outcome = await promptInstallPwa();
      if (outcome === 'accepted') {
        setActionMsg('앱 설치가 시작되었습니다.');
      }
      return;
    }
    setPwaGuideOpen((v) => !v);
  };

  return (
    <AppShell
      userEmail={userEmail}
      folders={folders}
      counts={counts}
      storageUsedBytes={storageUsedBytes}
      onOpenFolderManage={() => setFolderModalOpen(true)}
      mobileHeaderTitle="시스템 설정"
    >
      <main className="flex-1 min-h-0 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-7">
        <div className="max-w-3xl mx-auto space-y-5">
          {/* 상단 헤더 */}
          <div className="pb-2">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-slate-700 dark:text-slate-200" />
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                시스템 설정
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              설정 &gt; 시스템 설정
            </p>
          </div>

          {actionMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs sm:text-sm text-teal-800 dark:text-teal-200 flex items-center justify-between">
              <span>{actionMsg}</span>
              <button
                type="button"
                onClick={() => setActionMsg(null)}
                className="text-xs underline cursor-pointer"
              >
                닫기
              </button>
            </div>
          )}

          {/* 1. 계정 및 보안 (Supabase Auth) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <User className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                계정 및 보안 (Supabase Auth)
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {/* 이메일 (읽기 전용) */}
              <div className="py-3 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                  이메일 계정
                </span>
                <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {userEmail}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs shrink-0">
                    인증됨 · 변경 불가
                  </span>
                </div>
              </div>

              {/* 비밀번호 변경 */}
              <div className="py-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                    비밀번호
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPwForm((v) => !v);
                      setPwMessage(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {showPwForm ? '취소' : '비밀번호 변경'}
                  </button>
                </div>

                {pwMessage && (
                  <p
                    className={cn(
                      'text-xs px-3 py-2 rounded-lg',
                      pwMessage.type === 'ok'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    )}
                  >
                    {pwMessage.text}
                  </p>
                )}

                {showPwForm && (
                  <form
                    onSubmit={handlePasswordUpdate}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5"
                  >
                    <div className="relative">
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="새 비밀번호 (6자 이상)"
                        required
                        className="w-full h-9 pl-3 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={
                          showNewPw ? '새 비밀번호 숨기기' : '새 비밀번호 보기'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showNewPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showConfirmPw ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="새 비밀번호 확인"
                        required
                        className="w-full h-9 pl-3 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw((v) => !v)}
                        aria-label={
                          showConfirmPw
                            ? '비밀번호 확인 숨기기'
                            : '비밀번호 확인 보기'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showConfirmPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={pwBusy}
                        className="px-3.5 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {pwBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        변경 저장
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* 로그인 상태 유지 */}
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                    로그인 설정
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 text-xs sm:text-sm">
                    로그인 상태 유지 (30일)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.keepSignedIn}
                  onClick={() =>
                    updatePreferences({
                      keepSignedIn: !preferences.keepSignedIn,
                    })
                  }
                  className={cn(
                    'w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0',
                    preferences.keepSignedIn
                      ? 'bg-[#148F77]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'block w-5 h-5 rounded-full bg-white shadow transition-transform',
                      preferences.keepSignedIn
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    )}
                  />
                </button>
              </div>

              {/* 모든 기기에서 로그아웃 */}
              <div className="pt-3">
                <button
                  type="button"
                  onClick={handleSignOutAll}
                  className="px-3.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                >
                  모든 기기에서 로그아웃
                </button>
              </div>
            </div>
          </section>

          {/* 2. 저장소 및 백업 */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Database className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                저장소 및 백업
              </h2>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-slate-500 dark:text-slate-400">
                  Supabase Storage 사용량
                </span>
                <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                  {formatBytes(storageUsedBytes)} / 1.0GB 사용 중 (
                  {storagePercent.toFixed(1)}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#148F77] rounded-full transition-all duration-300"
                  style={{
                    width:
                      storageUsedBytes <= 0
                        ? '0%'
                        : `${Math.max(storagePercent, 1)}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleJsonBackup}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  전체 쪽지 JSON 백업
                </button>
                <button
                  type="button"
                  onClick={handleClearDrafts}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  임시보관함 비우기 ({counts.drafts})
                </button>
              </div>

              {/* 무료 플랜 일시 정지 안내 + 대시보드 링크 */}
              <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <Info className="w-4 h-4 text-[#148F77] shrink-0 mt-0.5" />
                  <p>
                    무료 플랜에서 7일 이상 미접속 시 프로젝트가 일시
                    정지(Pause)될 수 있으며, 데이터는 삭제되지 않고 대시보드에서
                    클릭 한 번으로 복구됩니다.
                  </p>
                </div>
                <a
                  href="https://supabase.com/dashboard/projects"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold transition-colors"
                >
                  Supabase 대시보드 바로가기
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </section>

          {/* 3. 화면 및 PWA 설정 */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <Monitor className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                화면 및 PWA 설정
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {/* 테마 설정 */}
              <div className="py-3 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                  테마 설정
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => updatePreferences({ theme: 'light' })}
                    className={cn(
                      'px-3 py-1.5 text-xs font-semibold flex items-center gap-1 cursor-pointer',
                      preferences.theme === 'light'
                        ? 'bg-[#148F77] text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {preferences.theme === 'light' && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    라이트 모드
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePreferences({ theme: 'dark' })}
                    className={cn(
                      'px-3 py-1.5 text-xs font-semibold flex items-center gap-1 cursor-pointer',
                      preferences.theme === 'dark'
                        ? 'bg-[#148F77] text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {preferences.theme === 'dark' && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    다크 모드
                  </button>
                </div>
              </div>

              {/* 기본 시작 폴더 */}
              <div className="py-3 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                  기본 시작 폴더
                </span>
                <WebSelect
                  ariaLabel="기본 시작 폴더"
                  value={preferences.defaultBox}
                  onChange={(val) => updatePreferences({ defaultBox: val })}
                  className="flex-1 min-w-[180px]"
                  options={[
                    { value: 'all', label: '전체 쪽지함' },
                    { value: 'unread', label: '안 읽은 쪽지' },
                    { value: 'starred', label: '중요 보관함' },
                    ...folders.map((f) => ({
                      value: f.id,
                      label: f.name,
                      color: f.color,
                    })),
                  ]}
                />
              </div>

              {/* 자동 저장 */}
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm w-32 shrink-0">
                    자동 저장
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 text-xs sm:text-sm">
                    쪽지 자동 임시저장 (10초)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.autoSaveDraft}
                  onClick={() =>
                    updatePreferences({
                      autoSaveDraft: !preferences.autoSaveDraft,
                    })
                  }
                  className={cn(
                    'w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0',
                    preferences.autoSaveDraft
                      ? 'bg-[#148F77]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'block w-5 h-5 rounded-full bg-white shadow transition-transform',
                      preferences.autoSaveDraft
                        ? 'translate-x-4'
                        : 'translate-x-0'
                    )}
                  />
                </button>
              </div>

              {/* 푸시 알림 설정 (VAPID Web Push) */}
              <div className="py-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      실시간 푸시 알림 (PC / 모바일)
                    </p>
                    <p className="text-xs text-slate-400">
                      다른 기기에서 새 쪽지를 저장하거나 공유받으면 알림을
                      받습니다. (iOS는 홈 화면에 추가한 앱에서 켜주세요.)
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pushSubscribed && (
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => void handleTestPush()}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        테스트 알림
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!pushSupported || pushBusy}
                      onClick={() => void handleTogglePush()}
                      className={cn(
                        'px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50',
                        pushSubscribed
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-300 dark:hover:bg-slate-600'
                          : 'bg-[#148F77] hover:bg-[#0D9488] text-white'
                      )}
                    >
                      {pushBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : pushSubscribed ? (
                        <BellOff className="w-3.5 h-3.5" />
                      ) : (
                        <Bell className="w-3.5 h-3.5" />
                      )}
                      {pushSubscribed ? '알림 끄기' : '알림 켜기'}
                    </button>
                  </div>
                </div>
                {pushMsg && (
                  <p className="text-xs text-[#148F77] font-medium">
                    {pushMsg}
                  </p>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium',
                        pushSupported
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      )}
                    >
                      Service Worker {pushSupported ? '활성' : '미지원/대기'}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium',
                        pushSubscribed
                          ? 'bg-[#148F77]/12 text-[#148F77]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      )}
                    >
                      백그라운드 푸시 {pushSubscribed ? '연결됨' : '꺼짐'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBgGuideOpen((v) => !v)}
                    className="text-xs font-semibold text-[#148F77] hover:underline cursor-pointer"
                  >
                    {bgGuideOpen
                      ? '백그라운드·시작앱 안내 닫기'
                      : '앱을 꺼도 알림 받기 / 시작앱 설정'}
                  </button>
                </div>

                {bgGuideOpen && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-2.5 leading-relaxed">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      백그라운드 알림 및 Windows 시작앱 등록 방법
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      웹 보안 정책상 브라우저가 OS 시작프로그램을 직접 등록할
                      수는 없지만, PWA 설치 후 아래 설정을 켜두면 앱/창을 꺼도
                      알림을 받을 수 있습니다.
                    </p>
                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        1. Windows PC (Edge / Chrome)
                      </p>
                      <p>
                        • <strong>시작앱 등록:</strong> 주소창에 아래 주소를
                        붙여넣어 Web Note 우클릭(또는 ⋮) →{' '}
                        <em>로그인 시 자동 시작</em>을 켜세요.
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {['edge://apps', 'chrome://apps'].map((addr) => (
                          <button
                            key={addr}
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(addr);
                                setCopiedSchemeUrl(addr);
                                setTimeout(
                                  () => setCopiedSchemeUrl(null),
                                  1800
                                );
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-mono cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-[#148F77]" />
                            {copiedSchemeUrl === addr ? `${addr} 복사됨` : addr}
                          </button>
                        ))}
                      </div>
                      <p className="pt-1">
                        • <strong>창을 꺼도 알림 받기:</strong> 브라우저 시스템
                        설정에서 <em>브라우저를 닫은 후에도 백그라운드 앱 계속 실행</em>
                        을 켜주세요.
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {[
                          'edge://settings/system',
                          'chrome://settings/system',
                        ].map((addr) => (
                          <button
                            key={addr}
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(addr);
                                setCopiedSchemeUrl(addr);
                                setTimeout(
                                  () => setCopiedSchemeUrl(null),
                                  1800
                                );
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-mono cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-[#148F77]" />
                            {copiedSchemeUrl === addr ? `${addr} 복사됨` : addr}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-700">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        2. Android 스마트폰
                      </p>
                      <p>
                        • PWA 설치 후 위 <strong>알림 켜기</strong>를 활성화하면
                        앱을 스와이프해 닫아도 FCM 푸시로 알림이 도착합니다.
                      </p>
                      <p>
                        • 알림이 지연될 경우 휴대폰 설정 → 애플리케이션 → Web
                        Note(또는 Chrome) → 배터리 → <strong>제한 없음</strong>
                        으로 설정해 주세요.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* PWA 설치 버튼 */}
              <div className="pt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  disabled={isStandalone}
                  className="px-4 py-2 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {isStandalone
                    ? '이미 앱(PWA)으로 실행 중입니다'
                    : '이 기기에 앱(PWA) 설치하기'}
                </button>

                {pwaGuideOpen && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      브라우저별 홈 화면 추가 / 앱 설치 안내
                    </p>
                    <p>
                      • <strong>Android (Chrome/삼성 인터넷):</strong> 우측 상단
                      메뉴(⋮) &gt; <em>앱 설치</em> 또는{' '}
                      <em>홈 화면에 추가</em>
                    </p>
                    <p>
                      • <strong>iOS (Safari):</strong> 하단 공유 버튼 &gt;{' '}
                      <em>홈 화면에 추가</em>
                    </p>
                    <p>
                      • <strong>PC (Chrome/Edge):</strong> 주소창 우측 설치
                      아이콘 클릭
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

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
    </AppShell>
  );
}
