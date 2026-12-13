'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  Palette,
  Check,
} from 'lucide-react';
import type { Folder } from '@/types/database';
import { FOLDER_COLORS, cn } from '@/lib/utils';
import { useDialog } from '@/components/DialogProvider';
import { useBackHandler } from '@/lib/useBackHandler';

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

interface ColorPaletteProps {
  selectedColor: string;
  onSelect: (color: string) => void;
}

function ColorPalette({ selectedColor, onSelect }: ColorPaletteProps) {
  const colorInputRef = useRef<HTMLInputElement | null>(null);
  const isPreset = FOLDER_COLORS.some(
    (c) => c.value.toLowerCase() === selectedColor.toLowerCase()
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      {FOLDER_COLORS.map((c) => {
        const active = selectedColor.toLowerCase() === c.value.toLowerCase();
        return (
          <button
            key={c.value}
            type="button"
            title={c.name}
            onClick={() => onSelect(c.value)}
            className={cn(
              'w-6 h-6 rounded-full border-2 transition cursor-pointer flex items-center justify-center',
              active
                ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-[#148F77]/35'
                : 'border-transparent hover:scale-105'
            )}
            style={{ backgroundColor: c.value }}
          >
            {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
          </button>
        );
      })}

      {/* 커스텀 색상 버튼 */}
      <div className="relative flex items-center">
        <button
          type="button"
          title="커스텀 색상 직접 지정"
          onClick={() => colorInputRef.current?.click()}
          className={cn(
            'h-6 px-2 rounded-full border text-[11px] font-medium flex items-center gap-1 transition cursor-pointer',
            !isPreset
              ? 'border-slate-900 dark:border-white ring-2 ring-[#148F77]/35 text-white'
              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
          )}
          style={!isPreset ? { backgroundColor: selectedColor } : undefined}
        >
          <Palette className="w-3 h-3" />
          <span>{!isPreset ? selectedColor.toUpperCase() : '직접선택'}</span>
        </button>
        <input
          ref={colorInputRef}
          type="color"
          value={selectedColor}
          onChange={(e) => onSelect(e.target.value)}
          aria-label="커스텀 폴더 색상 선택"
          className="sr-only"
        />
      </div>
    </div>
  );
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

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragPosition, setDragPosition] = useState<'top' | 'bottom'>('top');

  const { showConfirm } = useDialog();

  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingId) {
          e.stopPropagation();
          setEditingId(null);
          return;
        }
        if (showNewColorMenu) {
          setShowNewColorMenu(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, editingId, showNewColorMenu, onClose]);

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
    setShowNewColorMenu(false);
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

  const handleDragStart = (e: React.DragEvent, folderId: string) => {
    setDraggedId(folderId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', folderId);
  };

  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const pos = e.clientY < midY ? 'top' : 'bottom';
    setDragOverId(targetId);
    setDragPosition(pos);
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverId(null);

    if (!sourceId || sourceId === targetId) return;

    const ids = folders.map((f) => f.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndexRaw = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndexRaw === -1) return;

    const [moved] = ids.splice(fromIndex, 1);
    let insertIndex = ids.indexOf(targetId);
    if (dragPosition === 'bottom') {
      insertIndex += 1;
    }
    ids.splice(insertIndex, 0, moved);

    setBusy(true);
    setErrorMsg(null);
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

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <div
      onClick={() => {
        setShowNewColorMenu(false);
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-modal-title"
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          setShowNewColorMenu(false);
        }}
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#148F77] flex items-center justify-center">
              <FolderIcon className="w-4.5 h-4.5" />
            </div>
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

        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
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
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setShowNewColorMenu((v) => !v)}
                  title="폴더 색상 선택"
                  className="h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-750 cursor-pointer"
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                    style={{ backgroundColor: newColor }}
                  />
                  <span className="text-[10px] text-slate-400">▼</span>
                </button>
                {showNewColorMenu && (
                  <div className="absolute left-0 top-11 z-20 w-72 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      폴더 색상 선택
                    </p>
                    <ColorPalette
                      selectedColor={newColor}
                      onSelect={(color) => {
                        setNewColor(color);
                        setShowNewColorMenu(false);
                      }}
                    />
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
                className="h-10 px-4 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1 shrink-0 transition cursor-pointer"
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
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                폴더 목록 ({folders.length})
              </p>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                드래그로 순서 변경 · 더블클릭으로 수정
              </span>
            </div>

            {folders.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                생성된 폴더가 없습니다. 위에서 새 폴더를 추가해 보세요.
              </div>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {folders.map((folder, index) => {
                  const isEditing = editingId === folder.id;
                  const count = folderCounts[folder.id] || 0;
                  const isDragging = draggedId === folder.id;
                  const isDragTarget =
                    dragOverId === folder.id && draggedId !== folder.id;

                  return (
                    <div
                      key={folder.id}
                      draggable={!isEditing && !busy}
                      onDragStart={(e) => handleDragStart(e, folder.id)}
                      onDragOver={(e) => handleDragOver(e, folder.id)}
                      onDrop={(e) => handleDrop(e, folder.id)}
                      onDragEnd={handleDragEnd}
                      className={cn(
                        'rounded-xl border transition-all relative',
                        isEditing
                          ? 'border-[#148F77] bg-teal-50/30 dark:bg-teal-950/20 p-4 shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-3 py-2.5 hover:border-slate-300 dark:hover:border-slate-700',
                        isDragging && 'opacity-45 scale-[0.99]',
                        isDragTarget &&
                          dragPosition === 'top' &&
                          'border-t-2 border-t-[#148F77]',
                        isDragTarget &&
                          dragPosition === 'bottom' &&
                          'border-b-2 border-b-[#148F77]'
                      )}
                    >
                      {isEditing ? (
                        /* 2단 확장 편집 카드 */
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: editingColor }}
                            />
                            <span className="text-xs font-semibold text-[#148F77]">
                              폴더 수정
                            </span>
                          </div>

                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                saveEdit();
                              }
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingId(null);
                              }
                            }}
                            maxLength={30}
                            autoFocus
                            placeholder="폴더 이름 입력..."
                            className="w-full h-11 px-3.5 text-base font-medium rounded-xl border border-[#148F77] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#148F77]/25"
                          />

                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              폴더 색상
                            </p>
                            <ColorPalette
                              selectedColor={editingColor}
                              onSelect={setEditingColor}
                            />
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                              취소 (Esc)
                            </button>
                            <button
                              type="button"
                              disabled={busy || !editingName.trim()}
                              onClick={saveEdit}
                              className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                            >
                              저장 (Enter)
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div
                              title="드래그하여 순서 변경"
                              className="flex items-center gap-0.5 shrink-0 cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              <GripVertical className="w-4 h-4" />
                            </div>

                            <span
                              className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                              style={{
                                backgroundColor: folder.color || '#148F77',
                              }}
                            />
                            <FolderIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span
                              onDoubleClick={() => startEdit(folder)}
                              title="더블클릭하여 수정"
                              className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate cursor-text select-none"
                            >
                              {folder.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 mr-1">
                              {count}개
                            </span>
                            <button
                              type="button"
                              disabled={busy || index === 0}
                              onClick={() => moveFolder(index, -1)}
                              title="위로 이동"
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || index === folders.length - 1}
                              onClick={() => moveFolder(index, 1)}
                              title="아래로 이동"
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(folder)}
                              title="폴더 수정"
                              className="p-1.5 rounded-md text-slate-500 hover:text-[#148F77] hover:bg-teal-50 dark:hover:bg-teal-950/40 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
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
                      )}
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
