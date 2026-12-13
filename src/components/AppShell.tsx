'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Plus,
  Inbox,
  Star,
  User,
  FileEdit,
  Paperclip,
  Folder as FolderIcon,
  Settings,
  LogOut,
  Menu,
  X,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
  StickyNote,
  Trash2,
  Mail,
  Share2,
} from 'lucide-react';
import type { Folder } from '@/types/database';
import { cn, formatBytes, STORAGE_LIMIT_BYTES } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { useBackHandler } from '@/lib/useBackHandler';

export interface SidebarCounts {
  all: number;
  unread: number;
  starred: number;
  drafts: number;
  shared?: number;
  trash: number;
  attachments: number;
  folders: Record<string, number>;
  folderTotals?: Record<string, number>;
}

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string;
  folders: Folder[];
  counts: SidebarCounts;
  storageUsedBytes: number;
  activeBox?: string; // 'all' | 'starred' | 'self' | 'drafts' | folderId
  onSelectBox?: (box: string) => void;
  onComposeClick?: () => void;
  onOpenFolderManage?: () => void;
  mobileHeaderTitle?: string;
  mobileHeaderLeft?: React.ReactNode;
}

export function AppShell({
  children,
  userEmail,
  folders,
  counts,
  storageUsedBytes,
  activeBox,
  onSelectBox,
  onComposeClick,
  onOpenFolderManage,
  mobileHeaderTitle = 'Web Note',
  mobileHeaderLeft,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tabletCollapsed, setTabletCollapsed] = useState(false);

  useBackHandler(drawerOpen, () => setDrawerOpen(false));

  const storagePercent = Math.min(
    100,
    (storageUsedBytes / STORAGE_LIMIT_BYTES) * 100
  );

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  };

  const handleBoxNavigate = (box: string) => {
    setDrawerOpen(false);
    if (onSelectBox && pathname === '/notes') {
      onSelectBox(box);
    } else {
      router.push(`/notes?box=${encodeURIComponent(box)}`);
    }
  };

  const handleCompose = () => {
    setDrawerOpen(false);
    if (onComposeClick && pathname === '/notes') {
      onComposeClick();
    } else {
      router.push('/notes?compose=1');
    }
  };

  const isNotesPage = pathname === '/notes';
  const isAttachmentsPage = pathname === '/attachments';
  const isSettingsPage = pathname === '/settings';

  const sidebarContent = (
    <div className="flex flex-col h-full w-60 bg-[#132238] text-slate-200 select-none">
      {/* 상단 브랜드 로고 헤더 */}
      <div className="h-14 px-3.5 border-b border-white/10 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => handleBoxNavigate('all')}
          className="flex items-center gap-2.5 text-left group cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-[#148F77] group-hover:bg-[#0D9488] flex items-center justify-center shadow-xs transition-colors shrink-0">
            <StickyNote className="w-4 h-4 text-white" strokeWidth={2.2} />
          </div>
          <span className="text-base font-bold text-white tracking-tight">
            Web Note
          </span>
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="메뉴 닫기"
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 상단 + 쪽지 쓰기 */}
      <div className="p-3.5 flex items-center gap-2">
        <button
          type="button"
          onClick={handleCompose}
          className="flex-1 h-10 px-4 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>쪽지 쓰기</span>
        </button>
      </div>

      {/* 기본 메뉴 + 내 폴더 */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
        <button
          type="button"
          onClick={() => handleBoxNavigate('all')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'all'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Inbox className="w-4 h-4 shrink-0 text-slate-300" />
            <span className="truncate">전체 쪽지함</span>
          </span>
          {counts.all > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.all}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleBoxNavigate('unread')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'unread'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Mail className="w-4 h-4 shrink-0 text-[#148F77]" />
            <span className="truncate">안 읽은 쪽지</span>
          </span>
          {counts.unread > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.unread}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleBoxNavigate('starred')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'starred'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Star className="w-4 h-4 shrink-0 text-amber-400 fill-amber-400" />
            <span className="truncate">중요 보관함</span>
          </span>
          {counts.starred > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.starred}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleBoxNavigate('drafts')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'drafts'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <FileEdit className="w-4 h-4 shrink-0 text-slate-300" />
            <span className="truncate">임시 보관함</span>
          </span>
          {counts.drafts > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.drafts}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleBoxNavigate('shared')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'shared'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Share2 className="w-4 h-4 shrink-0 text-[#148F77]" />
            <span className="truncate">공유된 쪽지</span>
          </span>
          {(counts.shared ?? 0) > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.shared}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleBoxNavigate('trash')}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
            isNotesPage && activeBox === 'trash'
              ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Trash2 className="w-4 h-4 shrink-0 text-slate-300" />
            <span className="truncate">휴지통</span>
          </span>
          {counts.trash > 0 && (
            <span className="text-xs text-slate-300/90 tabular-nums shrink-0 pr-1.5">
              {counts.trash}
            </span>
          )}
        </button>

        <Link
          href="/attachments"
          onClick={() => setDrawerOpen(false)}
          className={cn(
            'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors',
            isAttachmentsPage
              ? 'bg-[#148F77] text-white font-semibold shadow-sm'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <span className="flex items-center gap-2.5 truncate">
            <Paperclip className="w-4 h-4 shrink-0" />
            <span className="truncate">첨부 파일함</span>
          </span>
          {counts.attachments > 0 && (
            <span className="text-xs opacity-90 tabular-nums shrink-0 pr-1.5">
              {counts.attachments}
            </span>
          )}
        </Link>

        {/* 내 폴더 섹션 */}
        <div className="pt-4 mt-3 border-t border-white/10">
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-xs font-medium text-slate-400">내 폴더</span>
            {onOpenFolderManage ? (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenFolderManage();
                }}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] text-slate-200 transition cursor-pointer"
              >
                관리
              </button>
            ) : (
              <Link
                href="/notes?manageFolders=1"
                onClick={() => setDrawerOpen(false)}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] text-slate-200 transition"
              >
                관리
              </Link>
            )}
          </div>

          <div className="space-y-0.5 max-h-48 overflow-y-auto pr-0.5">
            {folders.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500">
                생성된 폴더 없음
              </p>
            ) : (
              folders.map((folder) => {
                const isActive = isNotesPage && activeBox === folder.id;
                const count = counts.folders[folder.id] || 0;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => handleBoxNavigate(folder.id)}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer',
                      isActive
                        ? 'bg-white/12 text-white font-semibold border-l-2 border-[#148F77]'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: folder.color || '#0D9488' }}
                      />
                      <FolderIcon className="w-4 h-4 shrink-0 text-slate-400" />
                      <span className="truncate">{folder.name}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-xs text-slate-400 tabular-nums shrink-0 ml-1 pr-1.5">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </nav>

      {/* 하단 설정, 저장소 용량, 로그아웃 */}
      <div className="p-3 border-t border-white/10 space-y-3">
        <Link
          href="/settings"
          onClick={() => setDrawerOpen(false)}
          className={cn(
            'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors',
            isSettingsPage
              ? 'bg-white/12 text-white font-semibold'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          )}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>설정</span>
        </Link>

        {/* 개인 저장소 사용량 */}
        <div className="px-2 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>개인 저장소</span>
            <span className="tabular-nums text-slate-200 font-medium">
              {formatBytes(storageUsedBytes)} / 1.0GB
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#148F77] rounded-full transition-all duration-300"
              style={{
                width:
                  storageUsedBytes <= 0
                    ? '0%'
                    : `${Math.max(storagePercent, 1.5)}%`,
              }}
            />
          </div>
          <div className="pt-0.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/8 text-[11px] text-slate-300">
              <Zap className="w-3 h-3 text-emerald-400" />
              Supabase + Vercel
            </span>
          </div>
        </div>

        {/* 사용자 정보 & 별도 로그아웃 버튼 */}
        <div className="pt-2.5 border-t border-white/10 space-y-2.5 px-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-slate-200" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100 truncate">나</p>
              <p className="text-xs text-slate-400 truncate">
                {userEmail || 'admin@note.com'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-9 px-3 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>로그아웃</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-full flex flex-col md:flex-row overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* 모바일/태블릿 상단 헤더 (모바일: 항상 표시, 태블릿: 접기/펼치기 버튼) */}
      <header className="no-print md:hidden flex items-center justify-between h-12 px-3 bg-[#132238] text-white shrink-0 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          {mobileHeaderLeft ? (
            mobileHeaderLeft
          ) : (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="메뉴 열기"
              className="p-1.5 -ml-1 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <span className="text-sm font-semibold truncate">
            {mobileHeaderTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCompose}
          className="px-2.5 py-1 rounded-md bg-[#148F77] hover:bg-[#0D9488] text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          쓰기
        </button>
      </header>

      {/* 데스크톱 고정 사이드바 (lg 이상) + 태블릿 접이식 사이드바 (md ~ lg) */}
      <aside
        className={cn(
          'no-print hidden md:block shrink-0 h-full transition-all duration-200',
          tabletCollapsed ? 'md:w-0 lg:w-60 overflow-hidden' : 'md:w-60'
        )}
      >
        {sidebarContent}
      </aside>

      {/* 모바일 드로어 오버레이 */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* 메인 컨텐츠 영역 */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden relative">
        {/* 태블릿 전용 사이드바 토글 플로팅 버튼 (768px~1023px) */}
        <button
          type="button"
          onClick={() => setTabletCollapsed((v) => !v)}
          title={tabletCollapsed ? '사이드바 펼치기' : '사이드바 접기'}
          className="no-print hidden md:flex lg:hidden items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-sm fixed bottom-3 left-3 z-30 cursor-pointer"
        >
          {tabletCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        {children}
      </div>
    </div>
  );
}
