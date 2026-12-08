'use client';

import React, { useState } from 'react';
import {
  Folder as FolderIcon,
  X,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Loader2,
} from 'lucide-react';
import type { Folder } from '@/types/database';
import { FOLDER_COLORS } from '@/lib/utils';
import { useDialog } from '@/components/DialogProvider';

interface FolderManageModalProps {
  open: boolean;
  onClose: () => void;
  folders: Folder[];
  folderCounts: Record<string, number>;
  onCreateFolder: (name: string, color: string) => Promise<void>;
  onUpdateFolder: (id: string, name: string, color: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onReorderFolders: (orderedIds: string[]) => Promise<void>;
}

export function FolderManageModal({
  open,
  onClose,
  folders,
  folderCounts,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onReorderFolders,
}: FolderManageModalProps) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(FOLDER_COLORS[0].value);
  const [showNewColorMenu, setShowNewColorMenu] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingColor, setEditingColor] = useState<string>(FOLDER_COLORS[0].value);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { showConfirm } = useDialog();

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onCreateFolder(trimmed, newColor);
      setNewName('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '폴더 추가에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (folder: Folder) => {
    setEditingId(folder.id);
    setEditingName(folder.name);
    setEditingColor(folder.color || FOLDER_COLORS[0].value);
    setErrorMsg(null);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const trimmed = editingName.trim();
    if (!trimmed) {
      setErrorMsg('폴더 이름을 입력해 주세요.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onUpdateFolder(editingId, trimmed, editingColor);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '폴더 수정에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (folder: Folder) => {
    const count = folderCounts[folder.id] || 0;
    const confirmed = await showConfirm({
      title: '폴더 삭제',
      message:
        count > 0
          ? `'${folder.name}' 폴더를 삭제할까요?\n폴더 안의 ${count}개 쪽지는 삭제되지 않고 전체 쪽지함에 유지됩니다.`
          : `'${folder.name}' 폴더를 삭제할까요?`,
      confirmLabel: '삭제',
      danger: true,
    });
    if (!confirmed) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      await onDeleteFolder(folder.id);
      if (editingId === folder.id) setEditingId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '폴더 삭제에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  const moveFolder = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= folders.length) return;
    const ids = folders.map((f) => f.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    setBusy(true);
    try {
      await onReorderFolders(ids);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '순서 변경에 실패했습니다.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onMouseDown={() => {
        setShowNewColorMenu(false);
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-modal-title"
    >
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          setShowNewColorMenu(false);
        }}
        className="w-full max-w-[520px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FolderIcon className="w-5 h-5 text-slate-700 dark:text-slate-300" />
            <h2
              id="folder-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              내 폴더 관리
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {errorMsg && (
            <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}

          {/* 새 폴더 추가 */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              새 폴더 추가
            </p>
            <form onSubmit={handleAdd} className="flex items-center gap-2">
              <div
                className="relative"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setShowNewColorMenu((v) => !v)}
                  title="폴더 색상 선택"
                  className="h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-750 cursor-pointer"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: newColor }}
                  />
                  <span className="text-[10px] text-slate-400">▼</span>
                </button>
                {showNewColorMenu && (
                  <div className="absolute left-0 top-11 z-20 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center gap-1.5">
                    {FOLDER_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        title={c.name}
                        onClick={() => {
                          setNewColor(c.value);
                          setShowNewColorMenu(false);
                        }}
                        className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                          newColor === c.value
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="새 폴더 이름 입력..."
                maxLength={30}
                className="flex-1 min-w-0 h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#148F77]/30 focus:border-[#148F77]"
              />

              <button
                type="submit"
                disabled={busy || !newName.trim()}
                className="h-10 px-3.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1 shrink-0 transition cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                추가
              </button>
            </form>
          </div>

          {/* 폴더 목록 */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              폴더 목록 ({folders.length})
            </p>
            {folders.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                생성된 폴더가 없습니다. 위에서 새 폴더를 추가해 보세요.
              </div>
            ) : (
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {folders.map((folder, index) => {
                  const isEditing = editingId === folder.id;
                  const count = folderCounts[folder.id] || 0;

                  return (
                    <div
                      key={folder.id}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="flex items-center gap-0.5 shrink-0">
                          <GripVertical className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 hidden sm:block" />
                          <button
                            type="button"
                            disabled={busy || index === 0}
                            onClick={() => moveFolder(index, -1)}
                            title="위로 이동"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || index === folders.length - 1}
                            onClick={() => moveFolder(index, 1)}
                            title="아래로 이동"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-0 flex-wrap sm:flex-nowrap">
                            <div className="flex items-center gap-1 shrink-0">
                              {FOLDER_COLORS.slice(0, 5).map((c) => (
                                <button
                                  key={c.value}
                                  type="button"
                                  onClick={() => setEditingColor(c.value)}
                                  className={`w-3.5 h-3.5 rounded-full cursor-pointer ${
                                    editingColor === c.value
                                      ? 'ring-2 ring-offset-1 ring-slate-700 dark:ring-white'
                                      : 'opacity-70 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: c.value }}
                                />
                              ))}
                            </div>
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              className="flex-1 min-w-[90px] h-8 px-2.5 text-sm rounded-md border border-[#148F77] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={saveEdit}
                              className="text-xs font-semibold text-[#148F77] hover:underline px-1.5 cursor-pointer"
                            >
                              확인
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-xs text-slate-500 hover:underline px-1 cursor-pointer"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <>
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: folder.color || '#0D9488' }}
                            />
                            <FolderIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                              {folder.name}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          {count}개
                        </span>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => startEdit(folder)}
                            title="폴더 수정"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(folder)}
                          title="폴더 삭제"
                          className="p-1.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ※ 폴더를 삭제해도 안의 쪽지는 전체 쪽지함에 보관됩니다.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-sm font-semibold shrink-0 transition cursor-pointer"
          >
            완료
          </button>
        </div>
      </div>
    </div>
  );
}
