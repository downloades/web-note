'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Quote,
  Minus,
  Link as LinkIcon,
  RemoveFormatting,
  Palette,
  Highlighter,
  ChevronDown,
  Omega,
  Table as TableIcon,
  Check,
} from 'lucide-react';
import { cn, isHtmlContent, stripHtml } from '@/lib/utils';
import ExternalLinkModal from '@/components/ExternalLinkModal';
import { useBackHandler } from '@/lib/useBackHandler';

interface TableCellCoord {
  cell: HTMLTableCellElement;
  r1: number;
  r2: number;
  c1: number;
  c2: number;
}

function getTableGrid(table: HTMLTableElement): TableCellCoord[] {
  const occupied = new Map<string, boolean>();
  const coords: TableCellCoord[] = [];
  const rows = Array.from(table.rows);
  for (let r = 0; r < rows.length; r++) {
    let c = 0;
    const cells = Array.from(rows[r].cells);
    for (const cell of cells) {
      while (occupied.get(`${r}:${c}`)) {
        c++;
      }
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      const colSpan = Math.max(1, cell.colSpan || 1);
      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          occupied.set(`${r + dr}:${c + dc}`, true);
        }
      }
      coords.push({
        cell,
        r1: r,
        r2: r + rowSpan - 1,
        c1: c,
        c2: c + colSpan - 1,
      });
      c += colSpan;
    }
  }
  return coords;
}

function getEdgeTextNode(
  root: Node,
  fromEnd: boolean
): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  let current = walker.nextNode() as Text | null;
  while (current) {
    if (!fromEnd) return current;
    last = current;
    current = walker.nextNode() as Text | null;
  }
  return last;
}

function findAffectedAnchorForDeletion(
  editor: HTMLElement,
  sel: Selection,
  action: 'backspace' | 'delete' | 'cut'
): HTMLAnchorElement | null {
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.startContainer)) return null;

  const isTextAnchor = (a: HTMLAnchorElement | null): a is HTMLAnchorElement => {
    if (!a || !editor.contains(a)) return false;
    return (a.textContent || '').length > 0;
  };

  if (!range.collapsed) {
    const commonEl =
      range.commonAncestorContainer.nodeType === Node.TEXT_NODE
        ? range.commonAncestorContainer.parentElement
        : (range.commonAncestorContainer as HTMLElement | null);
    const directAnchor = commonEl?.closest('a') as HTMLAnchorElement | null;
    if (isTextAnchor(directAnchor)) return directAnchor;

    const anchors = Array.from(editor.querySelectorAll('a'));
    for (const a of anchors) {
      if (!isTextAnchor(a)) continue;
      try {
        if (range.intersectsNode(a)) return a;
      } catch {
        // ignore detached
      }
    }
    return null;
  }

  if (action === 'cut') return null;

  const container = range.startContainer;
  const offset = range.startOffset;
  const closestEl =
    container.nodeType === Node.TEXT_NODE
      ? container.parentElement
      : (container as HTMLElement | null);
  const insideAnchor = closestEl?.closest('a') as HTMLAnchorElement | null;

  if (isTextAnchor(insideAnchor)) {
    if (action === 'backspace') {
      const firstText = getEdgeTextNode(insideAnchor, false);
      const atStart =
        (container === firstText && offset === 0) ||
        (container === insideAnchor && offset === 0);
      if (!atStart) return insideAnchor;
    } else if (action === 'delete') {
      const lastText = getEdgeTextNode(insideAnchor, true);
      const atEnd =
        (container === lastText && offset === lastText.length) ||
        (container === insideAnchor &&
          offset === insideAnchor.childNodes.length);
      if (!atEnd) return insideAnchor;
    }
  }

  // 커서가 <a> 바로 바깥 경계에 붙어 있는 경우 체크
  if (action === 'backspace' && offset === 0) {
    let cur: Node | null = container;
    while (cur && cur !== editor) {
      if (cur.previousSibling) {
        const prev = cur.previousSibling;
        if (prev instanceof HTMLAnchorElement && isTextAnchor(prev)) {
          return prev;
        }
        if (prev instanceof HTMLElement) {
          const found = prev.querySelector('a:last-of-type') as HTMLAnchorElement | null;
          if (
            isTextAnchor(found) &&
            (prev.textContent || '').trimEnd().endsWith((found.textContent || '').trimEnd())
          ) {
            return found;
          }
        }
        break;
      }
      cur = cur.parentNode;
    }
  }

  if (action === 'delete') {
    const atNodeEnd =
      container.nodeType === Node.TEXT_NODE
        ? offset === (container as Text).length
        : offset === container.childNodes.length;
    if (atNodeEnd) {
      let cur: Node | null = container;
      while (cur && cur !== editor) {
        if (cur.nextSibling) {
          const next = cur.nextSibling;
          if (next instanceof HTMLAnchorElement && isTextAnchor(next)) {
            return next;
          }
          break;
        }
        cur = cur.parentNode;
      }
    }
  }

  return null;
}

interface RichNoteEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const RECENT_SYMBOLS_KEY = 'web-note-recent-symbols-v1';
const MAX_RECENT_SYMBOLS = 9;

const FONT_FAMILIES = [
  { label: '맑은 고딕', value: 'Malgun Gothic, Pretendard, sans-serif' },
  { label: '굴림', value: 'Gulim, sans-serif' },
  { label: '굴림체', value: 'GulimChe, monospace' },
  { label: '돋움', value: 'Dotum, sans-serif' },
  { label: '돋움체', value: 'DotumChe, monospace' },
  { label: '바탕', value: 'Batang, serif' },
  { label: '바탕체', value: 'BatangChe, monospace' },
  { label: '궁서', value: 'Gungsuh, serif' },
  { label: '궁서체', value: 'GungsuhChe, monospace' },
  { label: '나눔고딕', value: 'NanumGothic, Pretendard, sans-serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Courier New', value: 'Courier New, monospace' },
  { label: 'Tahoma', value: 'Tahoma, sans-serif' },
  { label: 'Times New Roman', value: 'Times New Roman, serif' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
  { label: 'Sans Serif', value: 'sans-serif' },
];

const FONT_SIZES_PX = [7, 8, 9, 10, 11, 12, 14, 18, 24, 36, 48];

const TEXT_COLORS = [
  'inherit',
  '#0F172A',
  '#475569',
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#16A34A',
  '#0D9488',
  '#2563EB',
  '#7C3AED',
];

const HIGHLIGHT_COLORS = [
  'transparent',
  '#FEF08A',
  '#BBF7D0',
  '#BAE6FD',
  '#DDD6FE',
  '#FBCFE8',
  '#E2E8F0',
];

const SPECIAL_SYMBOLS = [
  '{', '}', '[', ']', '<', '>', '《', '》', '「', '」', '『', '』', '【', '】',
  '‘', '’', '“', '”', '·', '…', '§', '※', '☆', '★', '○', '●', '◎', '◇',
  '◆', '□', '■', '△', '▲', '▽', '▼', '◁', '◀', '▷', '▶', '♠', '♤', '♥',
  '♡', '♣', '♧', '±', '×', '÷', '≠', '≤', '≥', '∞', '∴', '°', '′', '″',
  '∠', '⊥', '√', '∼', '∝', '∫', '∑', '∏', '♪', '♫', '→', '←', '↑', '↓',
  '↔', '↕', '↗', '↙', '↖', '↘', '№', '㈜', '™', '☎', '†', '‡', '®', '✓',
];

interface FormatStates {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  justifyLeft: boolean;
  justifyCenter: boolean;
  justifyRight: boolean;
}

const DEFAULT_STATES: FormatStates = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  unorderedList: false,
  orderedList: false,
  justifyLeft: false,
  justifyCenter: false,
  justifyRight: false,
};

function toEditorHtml(val: string): string {
  if (!val) return '';
  if (isHtmlContent(val)) return val;
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function hasRichFormatting(html: string): boolean {
  if (!html) return false;
  return /<(b|strong|i|em|u|s|strike|del|font|span|a|ul|ol|li|blockquote|hr|img|h[1-6])\b/i.test(
    html
  );
}

function isCommandUniformlyActive(
  editor: HTMLDivElement | null,
  command: string
): boolean {
  if (!editor) return false;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  if (!editor.contains(sel.anchorNode)) return false;

  if (sel.isCollapsed) {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }

  const range = sel.getRangeAt(0);
  const walker = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT
  );
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    if (
      current.nodeType === Node.TEXT_NODE &&
      current.textContent &&
      current.textContent.trim().length > 0 &&
      range.intersectsNode(current)
    ) {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  if (textNodes.length <= 1) {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }

  const tagMap: Record<string, string[]> = {
    bold: ['B', 'STRONG'],
    italic: ['I', 'EM'],
    underline: ['U'],
    strikeThrough: ['S', 'STRIKE', 'DEL'],
  };
  const targetTags = tagMap[command];
  if (!targetTags) {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }

  return textNodes.every((node) => {
    let el: HTMLElement | null = node.parentElement;
    while (el && el !== editor) {
      if (targetTags.includes(el.tagName)) return true;
      const style = window.getComputedStyle(el);
      if (
        command === 'bold' &&
        (style.fontWeight === 'bold' || Number(style.fontWeight) >= 600)
      ) {
        return true;
      }
      if (command === 'italic' && style.fontStyle === 'italic') return true;
      if (
        command === 'underline' &&
        style.textDecorationLine.includes('underline')
      ) {
        return true;
      }
      if (
        command === 'strikeThrough' &&
        style.textDecorationLine.includes('line-through')
      ) {
        return true;
      }
      el = el.parentElement;
    }
    return false;
  });
}

export function RichNoteEditor({
  value,
  onChange,
  placeholder = '여기에 쪽지/메모 내용을 작성하세요...',
}: RichNoteEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const editorWrapperRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingFontSizeRef = useRef<number | null>(null);
  const isEditingSizeInputRef = useRef(false);
  const selectedImgRef = useRef<HTMLImageElement | null>(null);
  const linkTargetImgRef = useRef<HTMLImageElement | null>(null);
  const linkTargetAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const externalLinkTargetAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const tableSelectStartRef = useRef<HTMLTableCellElement | null>(null);
  const isDraggingCellsRef = useRef(false);
  const selectedCellsRef = useRef<HTMLTableCellElement[]>([]);
  const openTableMenuRef = useRef<
    ((cells: HTMLTableCellElement[], anchorX?: number, anchorY?: number) => void) | null
  >(null);

  const [mode, setMode] = useState<'editor' | 'text'>('editor');
  const [states, setStates] = useState<FormatStates>(DEFAULT_STATES);

  const [selectedFontLabel, setSelectedFontLabel] = useState('맑은 고딕');
  const [fontSizeInput, setFontSizeInput] = useState('14');

  const [openMenu, setOpenMenu] = useState<
    'font' | 'size' | 'textColor' | 'bgColor' | 'symbol' | 'table' | null
  >(null);

  // 표 셀 선택 플로팅 메뉴 상태
  const [tableContextMenu, setTableContextMenu] = useState<{
    top: number;
    left: number;
    canMerge: boolean;
    bgColor: string;
  } | null>(null);

  // 표 열/행 경계 드래그 리사이즈 가이드선 & 커서
  const [tableHoverCursor, setTableHoverCursor] = useState<
    '' | 'col-resize' | 'row-resize'
  >('');
  const [tableResizeGuide, setTableResizeGuide] = useState<{
    orientation: 'vertical' | 'horizontal';
    pos: number;
  } | null>(null);
  const isResizingTableRef = useRef(false);

  // 표 삽입 상태
  const [tableCols, setTableCols] = useState(5);
  const [tableRows, setTableRows] = useState(4);
  const [tableDetailedOpen, setTableDetailedOpen] = useState(false);
  const [tableBorderWidth, setTableBorderWidth] = useState('1');
  const [tableBorderColor, setTableBorderColor] = useState('#cbd5e1');
  const [tableBgColor, setTableBgColor] = useState('#ffffff');

  // 이미지 4모서리 리사이즈 가이드 상태
  const [selectedImgBox, setSelectedImgBox] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    href: string | null;
  } | null>(null);

  const [recentSymbols, setRecentSymbols] = useState<string[]>([
    '★',
    '※',
    '→',
    '·',
    '✓',
    '○',
    '■',
    '♡',
    '☎',
  ]);

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkTargetIsImg, setLinkTargetIsImg] = useState(false);
  const [linkTargetHasExisting, setLinkTargetHasExisting] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [externalLinkConfirmHref, setExternalLinkConfirmHref] = useState<
    string | null
  >(null);
  const [linkDeleteConfirm, setLinkDeleteConfirm] = useState<{
    anchor: HTMLAnchorElement;
    range: Range;
    action: 'backspace' | 'delete' | 'cut';
  } | null>(null);
  const [textModeWarningOpen, setTextModeWarningOpen] = useState(false);

  useBackHandler(linkModalOpen, () => setLinkModalOpen(false));
  useBackHandler(Boolean(linkDeleteConfirm), () => setLinkDeleteConfirm(null));
  useBackHandler(textModeWarningOpen, () => setTextModeWarningOpen(false));

  // 최근 기호 불러오기
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(RECENT_SYMBOLS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as string[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setRecentSymbols(parsed.slice(0, MAX_RECENT_SYMBOLS));
          }
        }
      } catch {
        // ignore
      }
    });
  }, []);

  // 초기 마운트 및 모드 전환 시 contentEditable 동기화
  useEffect(() => {
    if (mode === 'editor' && editorRef.current) {
      const targetHtml = toEditorHtml(value);
      if (editorRef.current.innerHTML !== targetHtml) {
        editorRef.current.innerHTML = targetHtml;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // 바깥 영역 클릭 및 Esc 키 입력 시 드롭다운/모달 닫기
  useEffect(() => {
    const handleDocMouseDown = (e: MouseEvent) => {
      if (
        toolbarRef.current &&
        !toolbarRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const handleDocKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setLinkModalOpen(false);
        setTextModeWarningOpen(false);
        setLinkDeleteConfirm(null);
        setTableContextMenu(null);
      }
    };
    const handleWinMouseUp = () => {
      if (tableSelectStartRef.current && isDraggingCellsRef.current) {
        if (selectedCellsRef.current.length >= 2) {
          openTableMenuRef.current?.(selectedCellsRef.current);
        }
        tableSelectStartRef.current = null;
        isDraggingCellsRef.current = false;
      } else if (tableSelectStartRef.current) {
        tableSelectStartRef.current = null;
      }
    };
    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleDocKeyDown);
    window.addEventListener('mouseup', handleWinMouseUp);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleDocKeyDown);
      window.removeEventListener('mouseup', handleWinMouseUp);
    };
  }, []);

  const refreshSelectionState = useCallback(() => {
    if (mode !== 'editor' || !editorRef.current) return;
    if (isEditingSizeInputRef.current) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    if (!editorRef.current.contains(sel.anchorNode)) return;

    savedRangeRef.current = sel.getRangeAt(0).cloneRange();

    setStates({
      bold: isCommandUniformlyActive(editorRef.current, 'bold'),
      italic: isCommandUniformlyActive(editorRef.current, 'italic'),
      underline: isCommandUniformlyActive(editorRef.current, 'underline'),
      strikeThrough: isCommandUniformlyActive(
        editorRef.current,
        'strikeThrough'
      ),
      unorderedList: document.queryCommandState('insertUnorderedList'),
      orderedList: document.queryCommandState('insertOrderedList'),
      justifyLeft: document.queryCommandState('justifyLeft'),
      justifyCenter: document.queryCommandState('justifyCenter'),
      justifyRight: document.queryCommandState('justifyRight'),
    });

    if (pendingFontSizeRef.current !== null) {
      setFontSizeInput(String(pendingFontSizeRef.current));
      return;
    }

    const parentEl =
      sel.anchorNode?.nodeType === Node.TEXT_NODE
        ? sel.anchorNode.parentElement
        : (sel.anchorNode as HTMLElement | null);
    if (parentEl) {
      const computed = window.getComputedStyle(parentEl);
      const px = Math.round(parseFloat(computed.fontSize || '14'));
      if (Number.isFinite(px) && px > 0) {
        setFontSizeInput(String(px));
      }
    }
  }, [mode]);

  useEffect(() => {
    const onSelectionChange = () => refreshSelectionState();
    document.addEventListener('selectionchange', onSelectionChange);
    return () =>
      document.removeEventListener('selectionchange', onSelectionChange);
  }, [refreshSelectionState]);

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const exec = (command: string, commandValue?: string) => {
    if (mode !== 'editor' || !editorRef.current) return;
    const selectedCells = Array.from(
      editorRef.current.querySelectorAll<HTMLTableCellElement>(
        '.web-note-cell-selected'
      )
    );
    if (selectedCells.length > 0) {
      if (
        command === 'justifyLeft' ||
        command === 'justifyCenter' ||
        command === 'justifyRight'
      ) {
        const align =
          command === 'justifyLeft'
            ? 'left'
            : command === 'justifyCenter'
              ? 'center'
              : 'right';
        selectedCells.forEach((cell) => {
          cell.style.textAlign = align;
          cell
            .querySelectorAll<HTMLElement>('p, div, h1, h2, h3, h4, h5, h6')
            .forEach((el) => {
              el.style.textAlign = align;
            });
        });
        setStates((prev) => ({
          ...prev,
          justifyLeft: align === 'left',
          justifyCenter: align === 'center',
          justifyRight: align === 'right',
        }));
        onChange(getCleanEditorHtml());
        return;
      }

      const sel = window.getSelection();
      if (sel) {
        selectedCells.forEach((cell) => {
          const r = document.createRange();
          r.selectNodeContents(cell);
          sel.removeAllRanges();
          sel.addRange(r);
          document.execCommand(command, false, commandValue);
        });
        sel.removeAllRanges();
      }
      onChange(getCleanEditorHtml());
      return;
    }

    editorRef.current.focus();
    restoreSelection();
    document.execCommand(command, false, commandValue);
    onChange(getCleanEditorHtml());
    refreshSelectionState();
  };

  const applyFontSizePx = (pxValue: number, focusEditor = true) => {
    if (mode !== 'editor' || !editorRef.current) return;
    const clamped = Math.min(72, Math.max(7, pxValue));
    setFontSizeInput(String(clamped));

    const selectedCells = Array.from(
      editorRef.current.querySelectorAll<HTMLTableCellElement>(
        '.web-note-cell-selected'
      )
    );
    if (selectedCells.length > 0) {
      const sel = window.getSelection();
      if (sel) {
        selectedCells.forEach((cell) => {
          const r = document.createRange();
          r.selectNodeContents(cell);
          sel.removeAllRanges();
          sel.addRange(r);
          document.execCommand('fontSize', false, '7');
        });
        sel.removeAllRanges();
      }
      editorRef.current.querySelectorAll('font[size="7"]').forEach((el) => {
        const span = document.createElement('span');
        span.style.fontSize = `${clamped}px`;
        span.innerHTML = el.innerHTML;
        el.replaceWith(span);
      });
      onChange(getCleanEditorHtml());
      return;
    }

    if (focusEditor) {
      editorRef.current.focus();
      restoreSelection();
    }

    const sel = window.getSelection();
    const hasSelectionInEditor =
      sel &&
      sel.rangeCount > 0 &&
      editorRef.current.contains(sel.anchorNode);

    if (!hasSelectionInEditor || sel.isCollapsed) {
      // 다음 입력부터 바로 지정 크기로 적용되도록 pending 저장 + 커서 위치 span 삽입
      pendingFontSizeRef.current = clamped;
      if (focusEditor && hasSelectionInEditor) {
        const span = document.createElement('span');
        span.style.fontSize = `${clamped}px`;
        span.innerHTML = '&#8203;';
        const range = sel.getRangeAt(0);
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStart(span.firstChild!, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
        onChange(getCleanEditorHtml());
      }
      return;
    }

    pendingFontSizeRef.current = null;
    document.execCommand('fontSize', false, '7');
    const fonts = editorRef.current.querySelectorAll('font[size="7"]');
    fonts.forEach((el) => {
      const span = document.createElement('span');
      span.style.fontSize = `${clamped}px`;
      span.innerHTML = el.innerHTML;
      el.replaceWith(span);
    });

    onChange(getCleanEditorHtml());
    refreshSelectionState();
  };

  // 본문 클릭 시 pendingFontSize가 있으면 클릭 위치에 span을 세팅해 유지
  const handleEditorMouseUp = () => {
    if (pendingFontSizeRef.current !== null && editorRef.current) {
      const px = pendingFontSizeRef.current;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.isCollapsed) {
        const span = document.createElement('span');
        span.style.fontSize = `${px}px`;
        span.innerHTML = '&#8203;';
        const range = sel.getRangeAt(0);
        range.insertNode(span);
        const nextRange = document.createRange();
        nextRange.setStart(span.firstChild!, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
        setFontSizeInput(String(px));
        pendingFontSizeRef.current = null;
        return;
      }
    }
    refreshSelectionState();
  };

  // "1. " 또는 "- " 입력 후 스페이스 시 자동 목록 변환 (1. 이 중복되거나 2. 부터 시작하지 않도록 처리)
  const handleEditorKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== ' ' || mode !== 'editor' || !editorRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;

    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return;

    const text = anchorNode.textContent || '';
    const offset = sel.anchorOffset;
    const beforeCaret = text.slice(0, offset);

    // 줄의 시작 부분에서 "1. " 또는 "- " / "* " 를 입력한 경우만 변환
    const normalized = beforeCaret.replace(/\u00A0/g, ' ').replace(/\u200B/g, '');
    const isOrdered = normalized === '1. ';
    const isUnordered = normalized === '- ' || normalized === '* ';

    if (!isOrdered && !isUnordered) return;

    // 이미 리스트 안이라면 무시
    let parent: HTMLElement | null = anchorNode.parentElement;
    while (parent && parent !== editorRef.current) {
      if (parent.tagName === 'LI') return;
      parent = parent.parentElement;
    }

    // "1. " 또는 "- " 텍스트 삭제 후 목록 명령 실행
    const range = document.createRange();
    range.setStart(anchorNode, 0);
    range.setEnd(anchorNode, offset);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('delete');

    document.execCommand(
      isOrdered ? 'insertOrderedList' : 'insertUnorderedList',
      false
    );

    onChange(editorRef.current.innerHTML);
    refreshSelectionState();
  };

  const openImageLinkModal = (img: HTMLImageElement) => {
    if (mode !== 'editor' || !editorRef.current?.contains(img)) return;
    linkTargetImgRef.current = img;
    linkTargetAnchorRef.current = null;
    const existingHref = img.closest('a')?.getAttribute('href') || '';
    setLinkTargetIsImg(true);
    setLinkTargetHasExisting(Boolean(existingHref));
    setLinkText('');
    setLinkUrl(existingHref || 'https://');
    setOpenMenu(null);
    setLinkModalOpen(true);
  };

  const openTextLinkEditModal = (anchor: HTMLAnchorElement) => {
    if (mode !== 'editor' || !editorRef.current?.contains(anchor)) return;
    linkTargetAnchorRef.current = anchor;
    linkTargetImgRef.current = null;
    setLinkTargetIsImg(false);
    setLinkTargetHasExisting(true);
    setLinkText(anchor.textContent || '');
    setLinkUrl(anchor.getAttribute('href') || 'https://');
    setOpenMenu(null);
    setLinkModalOpen(true);
  };

  const openLinkModal = () => {
    if (mode !== 'editor') return;
    if (
      selectedImgRef.current &&
      editorRef.current?.contains(selectedImgRef.current)
    ) {
      openImageLinkModal(selectedImgRef.current);
      return;
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      const anchorEl = (
        sel.anchorNode?.nodeType === Node.TEXT_NODE
          ? sel.anchorNode.parentElement
          : (sel.anchorNode as HTMLElement | null)
      )?.closest('a') as HTMLAnchorElement | null;
      if (anchorEl && editorRef.current.contains(anchorEl)) {
        openTextLinkEditModal(anchorEl);
        return;
      }
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      setLinkText(sel.toString());
    } else {
      setLinkText('');
    }
    linkTargetImgRef.current = null;
    linkTargetAnchorRef.current = null;
    setLinkTargetIsImg(false);
    setLinkTargetHasExisting(false);
    setLinkUrl('https://');
    setOpenMenu(null);
    setLinkModalOpen(true);
  };

  const handleConfirmLink = (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = linkUrl.trim();
    if (!rawUrl || rawUrl === 'https://') return;
    const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;

    if (
      linkTargetIsImg &&
      linkTargetImgRef.current &&
      editorRef.current?.contains(linkTargetImgRef.current)
    ) {
      const img = linkTargetImgRef.current;
      const existingAnchor = img.closest('a');
      if (existingAnchor && editorRef.current.contains(existingAnchor)) {
        existingAnchor.setAttribute('href', safeUrl);
        existingAnchor.setAttribute('target', '_blank');
        existingAnchor.setAttribute('rel', 'noopener noreferrer');
        existingAnchor.style.cursor = 'pointer';
      } else {
        const anchor = document.createElement('a');
        anchor.setAttribute('href', safeUrl);
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
        anchor.style.cursor = 'pointer';
        img.parentNode?.insertBefore(anchor, img);
        anchor.appendChild(img);
      }
      updateSelectedImgBox();
      onChange(getCleanEditorHtml());
      setLinkModalOpen(false);
      linkTargetImgRef.current = null;
      return;
    }

    const display = linkText.trim() || safeUrl;
    if (
      !linkTargetIsImg &&
      linkTargetAnchorRef.current &&
      editorRef.current?.contains(linkTargetAnchorRef.current)
    ) {
      const anchor = linkTargetAnchorRef.current;
      anchor.setAttribute('href', safeUrl);
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
      anchor.style.color = '#2563EB';
      anchor.style.textDecoration = 'underline';
      anchor.style.cursor = 'pointer';
      anchor.textContent = display;
      onChange(getCleanEditorHtml());
      setLinkModalOpen(false);
      linkTargetAnchorRef.current = null;
      return;
    }

    editorRef.current?.focus();
    restoreSelection();

    const anchorHtml = `<a href="${safeUrl.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer" style="color: #2563EB; text-decoration: underline; cursor: pointer;">${display.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</a>`;
    document.execCommand('insertHTML', false, anchorHtml);

    if (editorRef.current) {
      onChange(getCleanEditorHtml());
    }
    setLinkModalOpen(false);
  };

  const handleRemoveLink = () => {
    if (linkTargetIsImg) {
      const img = linkTargetImgRef.current;
      if (img && editorRef.current?.contains(img)) {
        const existingAnchor = img.closest('a');
        if (existingAnchor && editorRef.current.contains(existingAnchor)) {
          existingAnchor.parentNode?.insertBefore(img, existingAnchor);
          if (existingAnchor.childNodes.length === 0) {
            existingAnchor.remove();
          }
          updateSelectedImgBox();
          onChange(getCleanEditorHtml());
        }
      }
      setLinkModalOpen(false);
      linkTargetImgRef.current = null;
      return;
    }

    const anchor = linkTargetAnchorRef.current;
    if (anchor && editorRef.current?.contains(anchor)) {
      const parent = anchor.parentNode;
      if (parent) {
        while (anchor.firstChild) {
          parent.insertBefore(anchor.firstChild, anchor);
        }
        anchor.remove();
      }
      onChange(getCleanEditorHtml());
    }
    setLinkModalOpen(false);
    linkTargetAnchorRef.current = null;
  };

  const updateSelectedImgBox = useCallback(() => {
    const img = selectedImgRef.current;
    const wrapper = editorWrapperRef.current;
    const editor = editorRef.current;
    if (!img || !wrapper || !editor || !editor.contains(img)) {
      setSelectedImgBox(null);
      return;
    }
    const imgRect = img.getBoundingClientRect();
    const wrapRect = wrapper.getBoundingClientRect();
    const anchorHref = img.closest('a')?.getAttribute('href') || null;
    setSelectedImgBox({
      top: imgRect.top - wrapRect.top,
      left: imgRect.left - wrapRect.left,
      width: imgRect.width,
      height: imgRect.height,
      href: anchorHref,
    });
  }, []);

  const startImageResize = (
    e: React.MouseEvent,
    corner: 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const img = selectedImgRef.current;
    const editor = editorRef.current;
    if (!img || !editor) return;

    const startX = e.clientX;
    const startWidth = img.getBoundingClientRect().width || img.width || 240;
    const maxWidth = Math.max(120, editor.clientWidth - 40);

    const handleMove = (ev: MouseEvent) => {
      const dx =
        corner === 'ne' || corner === 'se'
          ? ev.clientX - startX
          : startX - ev.clientX;
      const nextWidth = Math.max(
        40,
        Math.min(maxWidth, Math.round(startWidth + dx))
      );
      img.style.width = `${nextWidth}px`;
      img.style.height = 'auto';
      img.removeAttribute('height');
      updateSelectedImgBox();
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      updateSelectedImgBox();
      if (editorRef.current) {
        onChange(editorRef.current.innerHTML);
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const detectTableResizeHit = useCallback(
    (
      e: React.MouseEvent
    ): {
      type: 'col' | 'row';
      cell: HTMLTableCellElement;
      table: HTMLTableElement;
    } | null => {
      const cell = (e.target as HTMLElement).closest(
        'td, th'
      ) as HTMLTableCellElement | null;
      if (!cell || !editorRef.current?.contains(cell)) return null;
      const table = cell.closest('table');
      if (!table) return null;
      const rect = cell.getBoundingClientRect();
      if (Math.abs(rect.right - e.clientX) <= 5) {
        return { type: 'col', cell, table };
      }
      if (Math.abs(rect.bottom - e.clientY) <= 5) {
        return { type: 'row', cell, table };
      }
      return null;
    },
    []
  );

  const startTableResize = (
    e: React.MouseEvent,
    hit: {
      type: 'col' | 'row';
      cell: HTMLTableCellElement;
      table: HTMLTableElement;
    }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const wrapper = editorWrapperRef.current;
    if (!wrapper) return;
    const wrapRect = wrapper.getBoundingClientRect();

    isResizingTableRef.current = true;
    clearSelectedCells();
    setTableContextMenu(null);

    const { type, cell, table } = hit;

    if (type === 'col') {
      const colIndex = cell.cellIndex;
      // 각 열의 현재 폭을 px로 고정해 다른 열이 임의로 줄어들지 않게 함
      const firstRow = table.rows[0];
      if (firstRow) {
        const widths = Array.from(firstRow.cells).map(
          (c) => c.getBoundingClientRect().width
        );
        Array.from(table.rows).forEach((r) => {
          Array.from(r.cells).forEach((c, idx) => {
            if (widths[idx]) {
              c.style.width = `${Math.round(widths[idx])}px`;
            }
          });
        });
      }
      table.style.tableLayout = 'fixed';
      const startX = e.clientX;
      const startColWidth = cell.getBoundingClientRect().width;
      const startTableWidth = table.getBoundingClientRect().width;

      setTableResizeGuide({
        orientation: 'vertical',
        pos: e.clientX - wrapRect.left,
      });

      const handleMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startX;
        const nextColWidth = Math.max(36, Math.round(startColWidth + dx));
        const delta = nextColWidth - startColWidth;
        Array.from(table.rows).forEach((r) => {
          const targetCell = r.cells[colIndex];
          if (targetCell) {
            targetCell.style.width = `${nextColWidth}px`;
          }
        });
        table.style.width = `${Math.max(80, Math.round(startTableWidth + delta))}px`;
        setTableResizeGuide({
          orientation: 'vertical',
          pos: ev.clientX - wrapRect.left,
        });
      };

      const handleUp = () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
        isResizingTableRef.current = false;
        setTableResizeGuide(null);
        setTableHoverCursor('');
        onChange(getCleanEditorHtml());
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      return;
    }

    // 행 높이 조절
    const row = cell.parentElement as HTMLTableRowElement | null;
    if (!row) {
      isResizingTableRef.current = false;
      return;
    }
    const startY = e.clientY;
    const startRowHeight = row.getBoundingClientRect().height;

    setTableResizeGuide({
      orientation: 'horizontal',
      pos: e.clientY - wrapRect.top,
    });

    const handleMove = (ev: MouseEvent) => {
      const dy = ev.clientY - startY;
      const nextHeight = Math.max(24, Math.round(startRowHeight + dy));
      row.style.height = `${nextHeight}px`;
      Array.from(row.cells).forEach((c) => {
        c.style.height = `${nextHeight}px`;
      });
      setTableResizeGuide({
        orientation: 'horizontal',
        pos: ev.clientY - wrapRect.top,
      });
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      isResizingTableRef.current = false;
      setTableResizeGuide(null);
      setTableHoverCursor('');
      onChange(getCleanEditorHtml());
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const clearSelectedCells = useCallback(() => {
    for (const cell of selectedCellsRef.current) {
      cell.classList.remove('web-note-cell-selected');
    }
    selectedCellsRef.current = [];
  }, []);

  const getCleanEditorHtml = useCallback((): string => {
    if (!editorRef.current) return '';
    if (!editorRef.current.querySelector('.web-note-cell-selected')) {
      return editorRef.current.innerHTML;
    }
    const clone = editorRef.current.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll('.web-note-cell-selected')
      .forEach((el) => el.classList.remove('web-note-cell-selected'));
    return clone.innerHTML;
  }, []);

  const selectTableCellRange = (
    startCell: HTMLTableCellElement,
    endCell: HTMLTableCellElement
  ) => {
    const table = startCell.closest('table');
    if (!table || endCell.closest('table') !== table) return;

    const grid = getTableGrid(table);
    const startCoord = grid.find((item) => item.cell === startCell);
    const endCoord = grid.find((item) => item.cell === endCell);
    if (!startCoord || !endCoord) return;

    const r1 = Math.min(startCoord.r1, endCoord.r1);
    const r2 = Math.max(startCoord.r2, endCoord.r2);
    const c1 = Math.min(startCoord.c1, endCoord.c1);
    const c2 = Math.max(startCoord.c2, endCoord.c2);

    clearSelectedCells();
    const next: HTMLTableCellElement[] = [];
    for (const item of grid) {
      const intersects =
        item.r1 <= r2 && item.r2 >= r1 && item.c1 <= c2 && item.c2 >= c1;
      if (intersects) {
        item.cell.classList.add('web-note-cell-selected');
        next.push(item.cell);
      }
    }
    selectedCellsRef.current = next;
  };

  const openTableMenuForCells = (
    cells: HTMLTableCellElement[],
    anchorX?: number,
    anchorY?: number
  ) => {
    const wrapper = editorWrapperRef.current;
    if (!wrapper || cells.length === 0) return;
    const wrapRect = wrapper.getBoundingClientRect();
    const lastCell = cells[cells.length - 1];
    const cellRect = lastCell.getBoundingClientRect();

    const rawLeft =
      anchorX !== undefined
        ? anchorX - wrapRect.left
        : cellRect.right - wrapRect.left + 4;
    const rawTop =
      anchorY !== undefined
        ? anchorY - wrapRect.top + 6
        : cellRect.bottom - wrapRect.top + 4;

    const left = Math.max(8, Math.min(wrapRect.width - 224, rawLeft));
    const top = Math.max(8, Math.min(wrapRect.height - 210, rawTop));
    const bg = lastCell.style.backgroundColor || '#ffffff';

    setTableContextMenu({
      top,
      left,
      canMerge: cells.length >= 2,
      bgColor: bg.startsWith('#') ? bg : '#ffffff',
    });
  };

  useEffect(() => {
    openTableMenuRef.current = openTableMenuForCells;
  });

  const handleApplyCellBgColor = (color: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    const domCells = Array.from(
      editor.querySelectorAll<HTMLTableCellElement>('.web-note-cell-selected')
    );
    const targets =
      domCells.length > 0 ? domCells : [...selectedCellsRef.current];
    if (targets.length === 0) return;
    targets.forEach((cell) => {
      if (color) {
        cell.style.setProperty('background-color', color);
      } else {
        cell.style.removeProperty('background-color');
      }
    });
    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const getTargetTableCells = (): HTMLTableCellElement[] => {
    const editor = editorRef.current;
    if (!editor) return [];
    const domCells = Array.from(
      editor.querySelectorAll<HTMLTableCellElement>('.web-note-cell-selected')
    );
    return domCells.length > 0 ? domCells : [...selectedCellsRef.current];
  };

  const handleMergeSelectedCells = () => {
    const cells = getTargetTableCells();
    if (cells.length < 2) return;
    const table = cells[0].closest('table');
    if (!table) return;

    const grid = getTableGrid(table);
    const selectedSet = new Set(cells);
    const selectedCoords = grid
      .filter((item) => selectedSet.has(item.cell))
      .sort((a, b) => (a.r1 !== b.r1 ? a.r1 - b.r1 : a.c1 - b.c1));

    if (selectedCoords.length < 2) return;

    let minR = Infinity;
    let maxR = -1;
    let minC = Infinity;
    let maxC = -1;
    for (const item of selectedCoords) {
      minR = Math.min(minR, item.r1);
      maxR = Math.max(maxR, item.r2);
      minC = Math.min(minC, item.c1);
      maxC = Math.max(maxC, item.c2);
    }

    const firstCell = selectedCoords[0].cell;
    const contents = selectedCoords
      .map((item) => item.cell.innerHTML.replace(/<br\s*\/?>/gi, '').trim())
      .filter(Boolean);
    firstCell.innerHTML = contents.length > 0 ? contents.join('<br>') : '<br>';
    firstCell.colSpan = Math.max(1, maxC - minC + 1);
    firstCell.rowSpan = Math.max(1, maxR - minR + 1);

    for (let i = 1; i < selectedCoords.length; i++) {
      selectedCoords[i].cell.remove();
    }

    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const handleSplitCell = (dir: 'row' | 'col') => {
    const cell = getTargetTableCells()[0];
    if (!cell) return;
    const row = cell.parentElement as HTMLTableRowElement | null;
    const table = cell.closest('table');
    if (!row || !table) return;

    const grid = getTableGrid(table);
    const coord = grid.find((item) => item.cell === cell);
    if (!coord) return;

    if (dir === 'col') {
      if (cell.colSpan > 1) {
        cell.colSpan -= 1;
        const newCell = document.createElement('td');
        newCell.style.cssText = cell.style.cssText;
        newCell.rowSpan = cell.rowSpan;
        newCell.colSpan = 1;
        newCell.innerHTML = '<br>';
        row.insertBefore(newCell, cell.nextSibling);
      } else {
        for (const item of grid) {
          if (
            item.cell !== cell &&
            item.c1 <= coord.c1 &&
            item.c2 >= coord.c1
          ) {
            item.cell.colSpan = (item.cell.colSpan || 1) + 1;
          }
        }
        const newCell = document.createElement('td');
        newCell.style.cssText = cell.style.cssText;
        newCell.rowSpan = cell.rowSpan;
        newCell.colSpan = 1;
        newCell.innerHTML = '<br>';
        row.insertBefore(newCell, cell.nextSibling);
      }
    } else {
      if (cell.rowSpan > 1) {
        const targetRowIdx = coord.r2;
        cell.rowSpan -= 1;
        const targetRow = table.rows[targetRowIdx];
        if (targetRow) {
          const newCell = document.createElement('td');
          newCell.style.cssText = cell.style.cssText;
          newCell.colSpan = cell.colSpan;
          newCell.rowSpan = 1;
          newCell.innerHTML = '<br>';
          const afterItem = grid.find(
            (item) =>
              item.r1 === targetRowIdx &&
              item.c1 > coord.c1 &&
              item.cell.parentElement === targetRow
          );
          targetRow.insertBefore(newCell, afterItem?.cell || null);
        }
      } else {
        for (const item of grid) {
          if (
            item.cell !== cell &&
            item.r1 <= coord.r1 &&
            item.r2 >= coord.r1
          ) {
            item.cell.rowSpan = (item.cell.rowSpan || 1) + 1;
          }
        }
        const newRow = document.createElement('tr');
        const td = document.createElement('td');
        td.style.cssText = cell.style.cssText;
        td.colSpan = cell.colSpan;
        td.rowSpan = 1;
        td.innerHTML = '<br>';
        newRow.appendChild(td);
        row.parentElement?.insertBefore(newRow, row.nextSibling);
      }
    }

    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const handleInsertTableRowCol = (dir: 'row' | 'col') => {
    const cell = getTargetTableCells()[0];
    if (!cell) return;
    const row = cell.parentElement as HTMLTableRowElement | null;
    const table = cell.closest('table');
    if (!row || !table) return;

    if (dir === 'row') {
      const newRow = document.createElement('tr');
      for (let i = 0; i < row.cells.length; i++) {
        const td = document.createElement('td');
        td.style.cssText = row.cells[i].style.cssText;
        td.colSpan = row.cells[i].colSpan || 1;
        td.innerHTML = '<br>';
        newRow.appendChild(td);
      }
      row.parentElement?.insertBefore(newRow, row.nextSibling);
    } else {
      const targetIdx = cell.cellIndex + 1;
      for (const r of Array.from(table.rows)) {
        const refCell = r.cells[Math.min(targetIdx - 1, r.cells.length - 1)];
        const td = document.createElement('td');
        td.style.cssText = refCell?.style.cssText || cell.style.cssText;
        td.innerHTML = '<br>';
        r.insertBefore(td, r.cells[targetIdx] || null);
      }
    }

    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const handleDeleteTableRowCol = (dir: 'row' | 'col') => {
    const cells = getTargetTableCells();
    if (cells.length === 0) return;
    const table = cells[0].closest('table');
    if (!table) return;

    if (dir === 'row') {
      const rowsToDelete = new Set<HTMLTableRowElement>();
      for (const c of cells) {
        const r = c.parentElement as HTMLTableRowElement | null;
        if (r) rowsToDelete.add(r);
      }
      if (rowsToDelete.size >= table.rows.length) {
        table.remove();
      } else {
        rowsToDelete.forEach((r) => r.remove());
      }
    } else {
      const grid = getTableGrid(table);
      const colsToDelete = new Set<number>();
      for (const item of grid) {
        if (cells.includes(item.cell)) {
          for (let col = item.c1; col <= item.c2; col++) {
            colsToDelete.add(col);
          }
        }
      }
      const maxCol = grid.reduce((m, item) => Math.max(m, item.c2), -1);
      if (colsToDelete.size >= maxCol + 1) {
        table.remove();
      } else {
        for (const item of grid) {
          let overlap = 0;
          for (let col = item.c1; col <= item.c2; col++) {
            if (colsToDelete.has(col)) overlap++;
          }
          if (overlap === 0) continue;
          const span = item.c2 - item.c1 + 1;
          if (overlap >= span) {
            item.cell.remove();
          } else {
            item.cell.colSpan = Math.max(1, span - overlap);
          }
        }
        Array.from(table.rows).forEach((r) => {
          if (r.cells.length === 0) r.remove();
        });
        if (table.rows.length === 0) table.remove();
      }
    }

    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const handleDeleteWholeTable = () => {
    const cell = getTargetTableCells()[0];
    const table = cell?.closest('table');
    if (table) {
      table.remove();
    }
    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
  };

  const handleClearOrDeleteSelectedCells = (): boolean => {
    const editor = editorRef.current;
    if (!editor) return false;
    const domCells = Array.from(
      editor.querySelectorAll<HTMLTableCellElement>('.web-note-cell-selected')
    );
    const cells =
      domCells.length > 0 ? domCells : [...selectedCellsRef.current];
    if (cells.length < 2) return false;
    const table = cells[0]?.closest('table');
    if (!table) return false;

    const totalCells = table.querySelectorAll('td, th').length;
    if (cells.length >= totalCells) {
      table.remove();
    } else {
      cells.forEach((cell) => {
        cell.innerHTML = '<br>';
      });
    }
    clearSelectedCells();
    setTableContextMenu(null);
    onChange(getCleanEditorHtml());
    return true;
  };

  const handleInsertTable = (
    cols: number,
    rows: number,
    borderWidth = tableBorderWidth,
    borderColor = tableBorderColor,
    bgColor = tableBgColor
  ) => {
    if (mode !== 'editor' || !editorRef.current) return;
    const safeCols = Math.max(1, Math.min(20, Math.floor(cols) || 1));
    const safeRows = Math.max(1, Math.min(50, Math.floor(rows) || 1));
    const bw = Math.max(0, Math.min(6, Number(borderWidth) || 0));
    const borderStyle =
      bw === 0 ? 'none' : `${bw}px solid ${borderColor || '#cbd5e1'}`;
    const bgStyle = bgColor ? `background-color: ${bgColor};` : '';

    const cellsHtml = Array.from({ length: safeCols })
      .map(
        () =>
          `<td style="border: ${borderStyle}; ${bgStyle} padding: 8px 10px; min-width: 48px; vertical-align: top;"><br></td>`
      )
      .join('');
    const rowsHtml = Array.from({ length: safeRows })
      .map(() => `<tr>${cellsHtml}</tr>`)
      .join('');
    const tableHtml = `<table style="border-collapse: collapse; width: 100%; margin: 8px 0; table-layout: fixed;"><tbody>${rowsHtml}</tbody></table><p><br></p>`;

    editorRef.current.focus();
    restoreSelection();
    document.execCommand('insertHTML', false, tableHtml);
    onChange(editorRef.current.innerHTML);
    setOpenMenu(null);
    refreshSelectionState();
  };

  const handleInsertSymbol = (sym: string) => {
    if (mode !== 'editor') return;
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand('insertText', false, sym);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
    setRecentSymbols((prev) => {
      const next = [sym, ...prev.filter((s) => s !== sym)].slice(
        0,
        MAX_RECENT_SYMBOLS
      );
      try {
        localStorage.setItem(RECENT_SYMBOLS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setOpenMenu(null);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      imageFiles.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          if (!dataUrl || !editorRef.current) return;
          editorRef.current.focus();
          const imgHtml = `<img src="${dataUrl}" alt="붙여넣은 이미지" style="max-width: 100%; height: auto; border-radius: 8px; margin: 8px 0;" />`;
          document.execCommand('insertHTML', false, imgHtml);
          onChange(editorRef.current.innerHTML);
        };
        reader.readAsDataURL(file);
      });
      return;
    }

    // 외부/내부 복사 HTML 서식(글꼴, 크기, 굵기, 색상, 정렬, 링크 등)을 안전하게 보존
    const pastedHtml = e.clipboardData?.getData('text/html');
    if (pastedHtml && editorRef.current) {
      e.preventDefault();
      const doc = new DOMParser().parseFromString(pastedHtml, 'text/html');
      doc
        .querySelectorAll('script, style, meta, link, iframe, object, embed')
        .forEach((el) => el.remove());

      const allowedStyleProps = [
        'font-family',
        'font-size',
        'color',
        'background-color',
        'font-weight',
        'font-style',
        'text-decoration',
        'text-align',
      ];

      doc.body.querySelectorAll('*').forEach((node) => {
        const el = node as HTMLElement;
        el.removeAttribute('class');
        el.removeAttribute('id');
        Array.from(el.attributes).forEach((attr) => {
          if (attr.name.toLowerCase().startsWith('on')) {
            el.removeAttribute(attr.name);
          }
        });

        const keptStyles: string[] = [];
        allowedStyleProps.forEach((prop) => {
          const val = el.style.getPropertyValue(prop);
          if (!val) return;
          if (
            prop === 'background-color' &&
            /^(transparent|rgba?\(0,\s*0,\s*0,\s*0\)|rgb\(255,\s*255,\s*255\)|#fff(fff)?|white)$/i.test(
              val.trim()
            )
          ) {
            return;
          }
          keptStyles.push(`${prop}: ${val}`);
        });

        if (keptStyles.length > 0) {
          el.setAttribute('style', keptStyles.join('; '));
        } else {
          el.removeAttribute('style');
        }

        if (el.tagName === 'A') {
          const href = el.getAttribute('href') || '';
          if (/^javascript:/i.test(href.trim())) {
            el.removeAttribute('href');
          } else {
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          }
        }
      });

      document.execCommand('insertHTML', false, doc.body.innerHTML);
      onChange(editorRef.current.innerHTML);
      refreshSelectionState();
    }
  };

  const handleModeButton = (nextMode: 'editor' | 'text') => {
    if (nextMode === mode) return;
    if (nextMode === 'text') {
      if (hasRichFormatting(value)) {
        setTextModeWarningOpen(true);
        return;
      }
      onChange(stripHtml(value));
    }
    setMode(nextMode);
  };

  const activeBtnClass =
    'bg-[#148F77]/15 text-[#148F77] ring-1 ring-[#148F77]/40 font-semibold';
  const inactiveBtnClass =
    'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700';

  return (
    <div className="flex-1 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden relative">
      {/* 네이버 메일 스타일 서식 툴바 */}
      <div
        ref={toolbarRef}
        className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex items-center gap-1.5 flex-wrap select-none"
      >
        {/* 글꼴 선택 드롭다운 */}
        <div className="relative">
          <button
            type="button"
            disabled={mode !== 'editor'}
            onClick={() =>
              setOpenMenu((m) => (m === 'font' ? null : 'font'))
            }
            className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 disabled:opacity-40 flex items-center gap-1.5 min-w-[100px] justify-between cursor-pointer"
          >
            <span className="truncate">{selectedFontLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
          {openMenu === 'font' && (
            <div className="absolute left-0 top-9 z-30 w-44 max-h-64 overflow-y-auto py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
              {FONT_FAMILIES.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSelectedFontLabel(f.label);
                    exec('fontName', f.value);
                    setOpenMenu(null);
                  }}
                  style={{ fontFamily: f.value }}
                  className={cn(
                    'w-full text-left px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer',
                    selectedFontLabel === f.label
                      ? 'text-[#148F77] font-semibold bg-teal-50/60 dark:bg-teal-950/30'
                      : 'text-slate-700 dark:text-slate-200'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 글자 크기 (px 직접 입력 + 단계 선택) */}
        <div className="relative flex items-center">
          <div className="flex items-center h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
            <input
              type="text"
              inputMode="numeric"
              disabled={mode !== 'editor'}
              value={fontSizeInput}
              onFocus={() => {
                isEditingSizeInputRef.current = true;
              }}
              onChange={(e) =>
                setFontSizeInput(e.target.value.replace(/[^0-9]/g, ''))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  isEditingSizeInputRef.current = false;
                  const num = Number(fontSizeInput);
                  if (num >= 7 && num <= 72) applyFontSizePx(num, true);
                }
              }}
              onBlur={() => {
                isEditingSizeInputRef.current = false;
                const num = Number(fontSizeInput);
                if (num >= 7 && num <= 72) applyFontSizePx(num, false);
              }}
              aria-label="글자 크기 입력"
              className="w-10 h-full pl-2 text-xs text-center bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums"
            />
            <span className="text-[11px] text-slate-400 pr-1.5">px</span>
            <button
              type="button"
              disabled={mode !== 'editor'}
              onClick={() =>
                setOpenMenu((m) => (m === 'size' ? null : 'size'))
              }
              aria-label="글자 크기 목록"
              className="h-full px-1.5 border-l border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
          {openMenu === 'size' && (
            <div className="absolute left-0 top-9 z-30 w-24 max-h-60 overflow-y-auto py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
              {FONT_SIZES_PX.map((px) => (
                <button
                  key={px}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyFontSizePx(px, true);
                    setOpenMenu(null);
                  }}
                  className={cn(
                    'w-full text-left px-3 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer tabular-nums',
                    Number(fontSizeInput) === px
                      ? 'text-[#148F77] font-bold bg-teal-50/60 dark:bg-teal-950/30'
                      : 'text-slate-700 dark:text-slate-200'
                  )}
                >
                  {px}px
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* 굵게 / 기울임 / 밑줄 / 취소선 */}
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('bold');
          }}
          title="굵게"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.bold ? activeBtnClass : inactiveBtnClass
          )}
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('italic');
          }}
          title="기울임"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.italic ? activeBtnClass : inactiveBtnClass
          )}
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('underline');
          }}
          title="밑줄"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.underline ? activeBtnClass : inactiveBtnClass
          )}
        >
          <Underline className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('strikeThrough');
          }}
          title="취소선"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.strikeThrough ? activeBtnClass : inactiveBtnClass
          )}
        >
          <Strikethrough className="w-4 h-4" />
        </button>

        {/* 글자색 & 배경색 */}
        <div className="relative">
          <button
            type="button"
            disabled={mode !== 'editor'}
            onClick={() =>
              setOpenMenu((m) => (m === 'textColor' ? null : 'textColor'))
            }
            title="글자색"
            className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Palette className="w-4 h-4" />
          </button>
          {openMenu === 'textColor' && (
            <div className="absolute left-0 top-9 z-30 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl flex items-center gap-1.5">
              {TEXT_COLORS.map((color) =>
                color === 'inherit' ? (
                  <button
                    key="reset-text-color"
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      exec('foreColor', '#0F172A');
                      setOpenMenu(null);
                    }}
                    title="기본 글자색으로 되돌리기"
                    className="w-5 h-5 rounded-full border border-slate-300 bg-white relative overflow-hidden cursor-pointer hover:scale-110 transition-transform"
                  >
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-6 h-0.5 bg-rose-500 -rotate-45 block" />
                    </span>
                  </button>
                ) : (
                  <button
                    key={color}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      exec('foreColor', color);
                      setOpenMenu(null);
                    }}
                    className="w-5 h-5 rounded-full border border-slate-200 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                  />
                )
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            disabled={mode !== 'editor'}
            onClick={() =>
              setOpenMenu((m) => (m === 'bgColor' ? null : 'bgColor'))
            }
            title="배경 강조색"
            className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Highlighter className="w-4 h-4" />
          </button>
          {openMenu === 'bgColor' && (
            <div className="absolute left-0 top-9 z-30 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((color) =>
                color === 'transparent' ? (
                  <button
                    key="reset-bg-color"
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      exec('hiliteColor', 'transparent');
                      setOpenMenu(null);
                    }}
                    title="배경색 없음 (기본값)"
                    className="w-5 h-5 rounded-full border border-slate-300 bg-white relative overflow-hidden cursor-pointer hover:scale-110 transition-transform"
                  >
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-6 h-0.5 bg-rose-500 -rotate-45 block" />
                    </span>
                  </button>
                ) : (
                  <button
                    key={color}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      exec('hiliteColor', color);
                      setOpenMenu(null);
                    }}
                    className="w-5 h-5 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                    title={color}
                  />
                )
              )}
            </div>
          )}
        </div>

        <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* 정렬 */}
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('justifyLeft');
          }}
          title="왼쪽 정렬"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.justifyLeft ? activeBtnClass : inactiveBtnClass
          )}
        >
          <AlignLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('justifyCenter');
          }}
          title="가운데 정렬"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.justifyCenter ? activeBtnClass : inactiveBtnClass
          )}
        >
          <AlignCenter className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('justifyRight');
          }}
          title="오른쪽 정렬"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.justifyRight ? activeBtnClass : inactiveBtnClass
          )}
        >
          <AlignRight className="w-4 h-4" />
        </button>

        <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* 목록 / 인용 / 구분선 / 링크 / 문자표 / 서식 지우기 */}
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('insertUnorderedList');
          }}
          title="글머리 기호 (- 입력 후 스페이스)"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.unorderedList ? activeBtnClass : inactiveBtnClass
          )}
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('insertOrderedList');
          }}
          title="번호 매기기 (1. 입력 후 스페이스)"
          className={cn(
            'w-8 h-8 rounded-md disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors',
            states.orderedList ? activeBtnClass : inactiveBtnClass
          )}
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('formatBlock', 'blockquote');
          }}
          title="인용구"
          className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('insertHorizontalRule');
          }}
          title="구분선"
          className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={mode !== 'editor'}
          onClick={openLinkModal}
          title="링크 삽입"
          className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <LinkIcon className="w-4 h-4" />
        </button>

        {/* 문자표 (특수문자) */}
        <div className="relative">
          <button
            type="button"
            disabled={mode !== 'editor'}
            onClick={() =>
              setOpenMenu((m) => (m === 'symbol' ? null : 'symbol'))
            }
            title="문자표 (특수문자)"
            className={cn(
              'h-8 px-2 rounded-md disabled:opacity-40 flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors',
              openMenu === 'symbol' ? activeBtnClass : inactiveBtnClass
            )}
          >
            <Omega className="w-4 h-4" />
            <span className="hidden sm:inline">문자표</span>
          </button>
          {openMenu === 'symbol' && (
            <div className="fixed inset-x-3 top-28 sm:inset-x-auto sm:absolute sm:left-0 sm:top-9 z-30 sm:w-80 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl space-y-2.5">
              <div>
                <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                  자주 쓰는 기호 (최근 순)
                </p>
                {/* 한 줄 고정: 넘치는 오래된 기호는 자연스럽게 밀려나고 줄바꿈되지 않음 */}
                <div className="flex flex-nowrap items-center gap-1 overflow-hidden">
                  {recentSymbols.map((sym, i) => (
                    <button
                      key={`rec-${sym}-${i}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertSymbol(sym);
                      }}
                      className="w-7 h-7 shrink-0 rounded border border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:border-[#148F77] text-sm flex items-center justify-center cursor-pointer"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-700 pt-2">
                <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                  문자표
                </p>
                <div className="grid grid-cols-10 gap-1 max-h-44 overflow-y-auto">
                  {SPECIAL_SYMBOLS.map((sym, i) => (
                    <button
                      key={`sym-${i}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertSymbol(sym);
                      }}
                      className="h-7 rounded border border-slate-100 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:border-[#148F77] text-sm flex items-center justify-center cursor-pointer"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 표 삽입 (그리드 + 세부 설정) */}
        <div className="relative">
          <button
            type="button"
            disabled={mode !== 'editor'}
            onClick={() =>
              setOpenMenu((m) => (m === 'table' ? null : 'table'))
            }
            title="표 삽입"
            className={cn(
              'h-8 px-2 rounded-md disabled:opacity-40 flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors',
              openMenu === 'table' ? activeBtnClass : inactiveBtnClass
            )}
          >
            <TableIcon className="w-4 h-4" />
            <span className="hidden sm:inline">표</span>
          </button>
          {openMenu === 'table' && (
            <div className="fixed inset-x-3 top-28 sm:inset-x-auto sm:absolute sm:left-0 sm:top-9 z-30 sm:w-52 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  표 삽입{' '}
                  <span className="text-[#148F77] font-bold tabular-nums">
                    {tableCols}×{tableRows}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setTableDetailedOpen((v) => !v)}
                  className={cn(
                    'text-[11px] font-medium px-1.5 py-0.5 rounded transition cursor-pointer',
                    tableDetailedOpen
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-[#148F77]'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                  )}
                >
                  세부 설정
                </button>
              </div>

              {/* 10x10 컴팩트 그리드 */}
              <div className="grid grid-cols-10 gap-0.5 select-none">
                {Array.from({ length: 100 }).map((_, idx) => {
                  const r = Math.floor(idx / 10) + 1;
                  const c = (idx % 10) + 1;
                  const active = r <= tableRows && c <= tableCols;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onMouseEnter={() => {
                        setTableRows(r);
                        setTableCols(c);
                      }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertTable(c, r);
                      }}
                      aria-label={`${c}열 ${r}행 표 삽입`}
                      className={cn(
                        'w-4 h-4 rounded-[2px] border transition-colors cursor-pointer',
                        active
                          ? 'bg-[#148F77]/25 border-[#148F77]'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-[#148F77]'
                      )}
                    />
                  );
                })}
              </div>

              {/* 세부 설정 */}
              {tableDetailedOpen && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      열 개수
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={tableCols}
                      onChange={(e) =>
                        setTableCols(
                          Math.max(1, Math.min(20, Number(e.target.value) || 1))
                        )
                      }
                      className="w-20 h-6 px-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      행 개수
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={tableRows}
                      onChange={(e) =>
                        setTableRows(
                          Math.max(1, Math.min(50, Number(e.target.value) || 1))
                        )
                      }
                      className="w-20 h-6 px-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      테두리 두께
                    </span>
                    <select
                      value={tableBorderWidth}
                      onChange={(e) => setTableBorderWidth(e.target.value)}
                      className="w-20 h-6 px-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    >
                      <option value="1">1px</option>
                      <option value="2">2px</option>
                      <option value="3">3px</option>
                      <option value="0">없음</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      테두리 색
                    </span>
                    <input
                      type="color"
                      value={tableBorderColor}
                      onChange={(e) => setTableBorderColor(e.target.value)}
                      className="w-20 h-6 p-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      셀 배경색
                    </span>
                    <input
                      type="color"
                      value={tableBgColor}
                      onChange={(e) => setTableBgColor(e.target.value)}
                      className="w-20 h-6 p-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 cursor-pointer"
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertTable(tableCols, tableRows);
                      }}
                      className="h-6 px-2.5 rounded-md bg-[#148F77] hover:bg-[#0D9488] text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      적용
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={mode !== 'editor'}
          onMouseDown={(e) => {
            e.preventDefault();
            exec('removeFormat');
          }}
          title="서식 지우기"
          className="w-8 h-8 rounded-md bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <RemoveFormatting className="w-4 h-4" />
        </button>
      </div>

      {/* 본문 입력 영역 (기본 14px 통일) */}
      {mode === 'editor' ? (
        <div
          ref={editorWrapperRef}
          className="relative flex-1 min-h-0 flex flex-col"
        >
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => {
              onChange(getCleanEditorHtml());
              if (selectedImgRef.current) {
                updateSelectedImgBox();
              }
            }}
            onScroll={() => {
              if (selectedImgRef.current) updateSelectedImgBox();
              if (tableContextMenu) setTableContextMenu(null);
            }}
            onMouseDown={(e) => {
              const resizeHit = detectTableResizeHit(e);
              if (resizeHit) {
                startTableResize(e, resizeHit);
                return;
              }
              if (e.button !== 0) return;
              const cell = (e.target as HTMLElement).closest(
                'td, th'
              ) as HTMLTableCellElement | null;
              if (cell && editorRef.current?.contains(cell)) {
                tableSelectStartRef.current = cell;
                isDraggingCellsRef.current = false;
              } else {
                tableSelectStartRef.current = null;
                isDraggingCellsRef.current = false;
                clearSelectedCells();
                setTableContextMenu(null);
              }
            }}
            onMouseMove={(e) => {
              if (isResizingTableRef.current) return;
              if (
                e.buttons === 1 &&
                tableSelectStartRef.current &&
                editorRef.current
              ) {
                const endCell = (e.target as HTMLElement).closest(
                  'td, th'
                ) as HTMLTableCellElement | null;
                if (endCell && editorRef.current.contains(endCell)) {
                  if (endCell !== tableSelectStartRef.current) {
                    isDraggingCellsRef.current = true;
                  }
                  if (isDraggingCellsRef.current) {
                    e.preventDefault();
                    window.getSelection()?.removeAllRanges();
                    selectTableCellRange(tableSelectStartRef.current, endCell);
                  }
                }
                return;
              }
              const resizeHit = detectTableResizeHit(e);
              setTableHoverCursor(
                resizeHit
                  ? resizeHit.type === 'col'
                    ? 'col-resize'
                    : 'row-resize'
                  : ''
              );
            }}
            onContextMenu={(e) => {
              const cell = (e.target as HTMLElement).closest(
                'td, th'
              ) as HTMLTableCellElement | null;
              if (cell && editorRef.current?.contains(cell)) {
                e.preventDefault();
                if (!selectedCellsRef.current.includes(cell)) {
                  clearSelectedCells();
                  cell.classList.add('web-note-cell-selected');
                  selectedCellsRef.current = [cell];
                }
                openTableMenuForCells(
                  selectedCellsRef.current,
                  e.clientX,
                  e.clientY
                );
              }
            }}
            onKeyDown={(e) => {
              if (!editorRef.current) return;
              if (selectedCellsRef.current.length >= 2) {
                if (e.key === 'Delete' || e.key === 'Backspace') {
                  e.preventDefault();
                  handleClearOrDeleteSelectedCells();
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  clearSelectedCells();
                  setTableContextMenu(null);
                  return;
                }
              }
              if (
                (e.key === 'Backspace' || e.key === 'Delete') &&
                !e.nativeEvent.isComposing
              ) {
                const sel = window.getSelection();
                if (sel) {
                  const affected = findAffectedAnchorForDeletion(
                    editorRef.current,
                    sel,
                    e.key === 'Backspace' ? 'backspace' : 'delete'
                  );
                  if (affected) {
                    e.preventDefault();
                    setLinkDeleteConfirm({
                      anchor: affected,
                      range: sel.getRangeAt(0).cloneRange(),
                      action: e.key === 'Backspace' ? 'backspace' : 'delete',
                    });
                    return;
                  }
                }
              }
            }}
            onCut={(e) => {
              if (!editorRef.current) return;
              const sel = window.getSelection();
              if (!sel) return;
              const affected = findAffectedAnchorForDeletion(
                editorRef.current,
                sel,
                'cut'
              );
              if (affected) {
                e.preventDefault();
                setLinkDeleteConfirm({
                  anchor: affected,
                  range: sel.getRangeAt(0).cloneRange(),
                  action: 'cut',
                });
              }
            }}
            onKeyUp={handleEditorKeyUp}
            onMouseUp={() => {
              if (
                tableSelectStartRef.current &&
                isDraggingCellsRef.current &&
                selectedCellsRef.current.length >= 2
              ) {
                openTableMenuForCells(selectedCellsRef.current);
              } else if (tableSelectStartRef.current) {
                clearSelectedCells();
                setTableContextMenu(null);
              }
              tableSelectStartRef.current = null;
              isDraggingCellsRef.current = false;
              handleEditorMouseUp();
            }}
            onPaste={handlePaste}
            onClick={(e) => {
              const targetEl = e.target as HTMLElement;
              if (targetEl.tagName === 'IMG') {
                selectedImgRef.current = targetEl as HTMLImageElement;
                updateSelectedImgBox();
                return;
              }
              selectedImgRef.current = null;
              setSelectedImgBox(null);

              const anchor = targetEl.closest('a') as HTMLAnchorElement | null;
              const href = anchor?.getAttribute('href');
              if (anchor && href) {
                e.preventDefault();
                externalLinkTargetAnchorRef.current = anchor;
                setExternalLinkConfirmHref(href);
              }
            }}
            data-placeholder={placeholder}
            style={
              tableHoverCursor ? { cursor: tableHoverCursor } : undefined
            }
            className="flex-1 min-h-[340px] w-full p-5 text-[14px] leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none overflow-y-auto [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_a]:cursor-pointer [&_img]:cursor-pointer [&_table]:border-collapse [&_table]:max-w-full [&_table]:my-2 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
          />

          {/* 표 열/행 리사이즈 가이드선 */}
          {tableResizeGuide && (
            <div
              style={
                tableResizeGuide.orientation === 'vertical'
                  ? {
                      left: tableResizeGuide.pos,
                      top: 0,
                      bottom: 0,
                      width: 1,
                    }
                  : {
                      top: tableResizeGuide.pos,
                      left: 0,
                      right: 0,
                      height: 1,
                    }
              }
              className="absolute pointer-events-none bg-[#148F77] z-30"
            />
          )}

          {/* 표 셀 드래그/우클릭 플로팅 편집 메뉴 (네이버 메일 스타일) */}
          {tableContextMenu && (
            <div
              style={{
                top: tableContextMenu.top,
                left: tableContextMenu.left,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute z-30 w-[212px] p-3 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 shadow-lg space-y-1.5 text-[11px]"
            >
              <div className="flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300 w-12 shrink-0">
                  병합
                </span>
                <button
                  type="button"
                  disabled={!tableContextMenu.canMerge}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleMergeSelectedCells();
                  }}
                  className="flex-1 h-6 px-2 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <svg
                    viewBox="0 0 14 14"
                    className="w-3 h-3 text-slate-500 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.1"
                  >
                    <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                    <path d="M5 7h4M6.5 5.5L5 7l1.5 1.5M7.5 5.5L9 7 7.5 8.5" />
                  </svg>
                  <span>셀 병합</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300 w-12 shrink-0">
                  분할
                </span>
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSplitCell('row');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="1.5" y1="7" x2="12.5" y2="7" />
                    </svg>
                    <span>행</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSplitCell('col');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="7" y1="2" x2="7" y2="12" />
                    </svg>
                    <span>열</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300 w-12 shrink-0">
                  삽입
                </span>
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleInsertTableRowCol('row');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="1.5" y1="6" x2="12.5" y2="6" />
                      <path d="M7 8v3M5.5 9.5h3" />
                    </svg>
                    <span>행</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleInsertTableRowCol('col');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="6" y1="2" x2="6" y2="12" />
                      <path d="M9.5 5.5v3M8 7h3" />
                    </svg>
                    <span>열</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300 w-12 shrink-0">
                  삭제
                </span>
                <div className="flex-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleDeleteTableRowCol('row');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-300 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="1.5" y1="6" x2="12.5" y2="6" />
                      <path d="M5.5 9.5h3" />
                    </svg>
                    <span>행</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleDeleteTableRowCol('col');
                    }}
                    className="h-6 px-1.5 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-300 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 14 14"
                      className="w-3 h-3 text-slate-500 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.1"
                    >
                      <rect x="1.5" y="2" width="11" height="10" rx="0.5" />
                      <line x1="6" y1="2" x2="6" y2="12" />
                      <path d="M8 7h3" />
                    </svg>
                    <span>열</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-slate-600 dark:text-slate-300 w-12 shrink-0">
                  셀배경색
                </span>
                <div className="flex-1 flex items-center gap-1">
                  <label className="relative flex-1 h-6 rounded-[3px] border border-slate-300 dark:border-slate-600 overflow-hidden cursor-pointer flex items-center justify-center">
                    <span
                      className="w-full h-full block"
                      style={{
                        backgroundColor: tableContextMenu.bgColor || '#ffffff',
                      }}
                    />
                    <input
                      type="color"
                      value={tableContextMenu.bgColor}
                      onChange={(e) => handleApplyCellBgColor(e.target.value)}
                      aria-label="선택한 셀 배경색 변경"
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleApplyCellBgColor('');
                    }}
                    title="배경색 없음"
                    className="w-6 h-6 rounded-[3px] border border-slate-300 dark:border-slate-600 text-[11px] text-slate-400 hover:text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="pt-1 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                {tableContextMenu.canMerge && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleClearOrDeleteSelectedCells();
                    }}
                    className="flex-1 h-6 px-2 rounded-[3px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    내용 지우기 (Del)
                  </button>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleDeleteWholeTable();
                  }}
                  className="flex-1 h-6 px-2 rounded-[3px] border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-300 font-medium cursor-pointer"
                >
                  표 삭제
                </button>
              </div>
            </div>
          )}

          {/* 이미지 4모서리 리사이즈 가이드 */}
          {selectedImgBox && (
            <div
              style={{
                top: selectedImgBox.top,
                left: selectedImgBox.left,
                width: selectedImgBox.width,
                height: selectedImgBox.height,
              }}
              className="absolute pointer-events-none border-2 border-[#148F77] z-20"
            >
              <button
                type="button"
                aria-label="왼쪽 위 모서리 크기 조절"
                onMouseDown={(e) => startImageResize(e, 'nw')}
                className="pointer-events-auto absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-[#148F77] rounded-[2px] cursor-nwse-resize shadow-xs"
              />
              <button
                type="button"
                aria-label="오른쪽 위 모서리 크기 조절"
                onMouseDown={(e) => startImageResize(e, 'ne')}
                className="pointer-events-auto absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-[#148F77] rounded-[2px] cursor-nesw-resize shadow-xs"
              />
              <button
                type="button"
                aria-label="왼쪽 아래 모서리 크기 조절"
                onMouseDown={(e) => startImageResize(e, 'sw')}
                className="pointer-events-auto absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-[#148F77] rounded-[2px] cursor-nesw-resize shadow-xs"
              />
              <button
                type="button"
                aria-label="오른쪽 아래 모서리 크기 조절"
                onMouseDown={(e) => startImageResize(e, 'se')}
                className="pointer-events-auto absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-[#148F77] rounded-[2px] cursor-nwse-resize shadow-xs"
              />
              <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900/85 text-white text-[10px] font-medium tabular-nums whitespace-nowrap">
                {Math.round(selectedImgBox.width)} ×{' '}
                {Math.round(selectedImgBox.height)}
              </span>
              <div className="pointer-events-auto absolute -top-7 right-0 flex items-center gap-1 rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-white shadow-md">
                {selectedImgBox.href && (
                  <>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setExternalLinkConfirmHref(selectedImgBox.href);
                      }}
                      className="px-1.5 py-0.5 rounded text-sky-300 hover:bg-white/15 cursor-pointer whitespace-nowrap"
                    >
                      링크 열기
                    </button>
                    <span className="text-white/30">|</span>
                  </>
                )}
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const img = selectedImgRef.current;
                    if (!img) return;
                    openImageLinkModal(img);
                  }}
                  className="px-1.5 py-0.5 rounded hover:bg-white/15 cursor-pointer whitespace-nowrap"
                >
                  {selectedImgBox.href ? '링크 수정' : '링크 추가'}
                </button>
                <span className="text-white/30">|</span>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const img = selectedImgRef.current;
                    if (!img) return;
                    img.style.removeProperty('width');
                    img.style.setProperty('height', 'auto');
                    updateSelectedImgBox();
                    onChange(getCleanEditorHtml());
                  }}
                  className="px-1.5 py-0.5 rounded hover:bg-white/15 cursor-pointer whitespace-nowrap"
                >
                  원본 크기
                </button>
                <span className="text-white/30">|</span>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const img = selectedImgRef.current;
                    if (!img) return;
                    const parentAnchor = img.closest('a');
                    if (
                      parentAnchor &&
                      editorRef.current?.contains(parentAnchor) &&
                      parentAnchor.textContent?.trim() === ''
                    ) {
                      parentAnchor.remove();
                    } else {
                      img.remove();
                    }
                    selectedImgRef.current = null;
                    setSelectedImgBox(null);
                    onChange(getCleanEditorHtml());
                  }}
                  className="px-1.5 py-0.5 rounded text-rose-300 hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
                >
                  삭제
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-h-[340px] w-full p-5 text-[14px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 bg-transparent focus:outline-none resize-none"
        />
      )}

      {/* 하단 모드 전환 (Editor / TEXT) */}
      <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-400">
          이미지 Ctrl+V 붙여넣기 및 1. / - 자동 목록을 지원합니다.
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleModeButton('editor')}
            className={cn(
              'px-2 py-0.5 rounded font-medium cursor-pointer',
              mode === 'editor'
                ? 'text-[#148F77] font-bold'
                : 'text-slate-400 hover:text-slate-600'
            )}
          >
            Editor
          </button>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <button
            type="button"
            onClick={() => handleModeButton('text')}
            className={cn(
              'px-2 py-0.5 rounded font-medium cursor-pointer',
              mode === 'text'
                ? 'text-[#148F77] font-bold'
                : 'text-slate-400 hover:text-slate-600'
            )}
          >
            TEXT
          </button>
        </div>
      </div>

      {/* 링크 삽입/수정 웹 모달 */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLinkModalOpen(false);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmLink}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {linkTargetIsImg
                ? linkTargetHasExisting
                  ? '이미지 링크 수정'
                  : '이미지에 링크 추가'
                : linkTargetHasExisting
                  ? '링크 수정'
                  : '링크 추가'}
            </h3>
            <div className="space-y-3">
              {!linkTargetIsImg && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    표시할 텍스트 (선택)
                  </label>
                  <input
                    type="text"
                    value={linkText}
                    onChange={(e) => setLinkText(e.target.value)}
                    placeholder="비워두면 URL이 그대로 표시됩니다"
                    className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  이동할 URL
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                {linkTargetHasExisting && (
                  <button
                    type="button"
                    onClick={handleRemoveLink}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs sm:text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    링크 제거
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 하이퍼링크 일부 삭제 시 링크 해제 경고 모달 */}
      {linkDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              const saved = linkDeleteConfirm.range;
              setLinkDeleteConfirm(null);
              editorRef.current?.focus();
              const sel = window.getSelection();
              if (sel) {
                sel.removeAllRanges();
                sel.addRange(saved);
              }
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                하이퍼링크가 지워집니다
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                하이퍼링크가 걸린 글의 일부를 삭제하면 연결된 하이퍼링크가 함께
                지워집니다. 계속하시겠습니까?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const saved = linkDeleteConfirm.range;
                  setLinkDeleteConfirm(null);
                  editorRef.current?.focus();
                  const sel = window.getSelection();
                  if (sel) {
                    sel.removeAllRanges();
                    sel.addRange(saved);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  const { anchor, range, action } = linkDeleteConfirm;
                  setLinkDeleteConfirm(null);
                  if (anchor && editorRef.current?.contains(anchor)) {
                    const parent = anchor.parentNode;
                    if (parent) {
                      while (anchor.firstChild) {
                        parent.insertBefore(anchor.firstChild, anchor);
                      }
                      anchor.remove();
                    }
                  }
                  editorRef.current?.focus();
                  const sel = window.getSelection();
                  if (sel) {
                    sel.removeAllRanges();
                    sel.addRange(range);
                  }
                  document.execCommand(
                    action === 'delete' ? 'forwardDelete' : 'delete'
                  );
                  if (editorRef.current) {
                    onChange(getCleanEditorHtml());
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      <ExternalLinkModal
        href={externalLinkConfirmHref}
        onClose={() => {
          setExternalLinkConfirmHref(null);
          externalLinkTargetAnchorRef.current = null;
          editorRef.current?.focus();
        }}
        onEdit={() => {
          const anchor = externalLinkTargetAnchorRef.current;
          setExternalLinkConfirmHref(null);
          externalLinkTargetAnchorRef.current = null;
          if (anchor && editorRef.current?.contains(anchor)) {
            const imgInside = anchor.querySelector('img');
            if (imgInside && (anchor.textContent || '').trim() === '') {
              openImageLinkModal(imgInside as HTMLImageElement);
            } else {
              openTextLinkEditModal(anchor);
            }
          }
        }}
        onRemove={() => {
          const anchor = externalLinkTargetAnchorRef.current;
          setExternalLinkConfirmHref(null);
          externalLinkTargetAnchorRef.current = null;
          if (anchor && editorRef.current?.contains(anchor)) {
            const parent = anchor.parentNode;
            if (parent) {
              while (anchor.firstChild) {
                parent.insertBefore(anchor.firstChild, anchor);
              }
              anchor.remove();
            }
            if (selectedImgRef.current) {
              updateSelectedImgBox();
            }
            onChange(getCleanEditorHtml());
          }
          editorRef.current?.focus();
        }}
      />

      {/* Editor -> TEXT 전환 서식 손실 안내 모달 */}
      {textModeWarningOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTextModeWarningOpen(false);
          }}
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                일반 텍스트 모드로 전환할까요?
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                TEXT 모드로 전환하면 본문에 적용된 굵기, 밑줄, 글자 색상, 크기,
                링크 등의 서식이 모두 사라지고 순수 텍스트만 남게 됩니다.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTextModeWarningOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  setTextModeWarningOpen(false);
                  onChange(stripHtml(value));
                  setMode('text');
                }}
                className="px-4 py-1.5 rounded-lg bg-[#148F77] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
