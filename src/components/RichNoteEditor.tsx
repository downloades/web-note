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
  ExternalLink,
} from 'lucide-react';
import { cn, isHtmlContent, stripHtml } from '@/lib/utils';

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
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingFontSizeRef = useRef<number | null>(null);
  const isEditingSizeInputRef = useRef(false);

  const [mode, setMode] = useState<'editor' | 'text'>('editor');
  const [states, setStates] = useState<FormatStates>(DEFAULT_STATES);

  const [selectedFontLabel, setSelectedFontLabel] = useState('맑은 고딕');
  const [fontSizeInput, setFontSizeInput] = useState('14');

  const [openMenu, setOpenMenu] = useState<
    'font' | 'size' | 'textColor' | 'bgColor' | 'symbol' | null
  >(null);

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
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [activeLinkHref, setActiveLinkHref] = useState<string | null>(null);
  const [textModeWarningOpen, setTextModeWarningOpen] = useState(false);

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
      }
    };
    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleDocKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleDocKeyDown);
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
    if (mode !== 'editor') return;
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand(command, false, commandValue);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
    refreshSelectionState();
  };

  const applyFontSizePx = (pxValue: number, focusEditor = true) => {
    if (mode !== 'editor' || !editorRef.current) return;
    const clamped = Math.min(72, Math.max(7, pxValue));
    setFontSizeInput(String(clamped));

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
        onChange(editorRef.current.innerHTML);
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

    onChange(editorRef.current.innerHTML);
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

  const openLinkModal = () => {
    if (mode !== 'editor') return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      setLinkText(sel.toString());
    } else {
      setLinkText('');
    }
    setLinkUrl('https://');
    setOpenMenu(null);
    setLinkModalOpen(true);
  };

  const handleConfirmLink = (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = linkUrl.trim();
    if (!rawUrl || rawUrl === 'https://') return;
    const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const display = linkText.trim() || safeUrl;

    editorRef.current?.focus();
    restoreSelection();

    const anchorHtml = `<a href="${safeUrl.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer" style="color: #2563EB; text-decoration: underline; cursor: pointer;">${display.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</a>`;
    document.execCommand('insertHTML', false, anchorHtml);

    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
    setLinkModalOpen(false);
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
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => onChange(e.currentTarget.innerHTML)}
          onKeyUp={handleEditorKeyUp}
          onMouseUp={handleEditorMouseUp}
          onPaste={handlePaste}
          onClick={(e) => {
            const anchor = (e.target as HTMLElement).closest('a');
            if (anchor && anchor.getAttribute('href')) {
              setActiveLinkHref(anchor.getAttribute('href'));
            } else {
              setActiveLinkHref(null);
            }
          }}
          data-placeholder={placeholder}
          className="flex-1 min-h-[340px] w-full p-5 text-[14px] leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none overflow-y-auto [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#148F77] [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_a]:text-blue-600 [&_a]:underline [&_a]:cursor-pointer empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
        />
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-h-[340px] w-full p-5 text-[14px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 bg-transparent focus:outline-none resize-none"
        />
      )}

      {/* 에디터 내 링크 클릭 시 바로가기 바 */}
      {activeLinkHref && mode === 'editor' && (
        <div className="px-4 py-1.5 bg-blue-50 dark:bg-blue-950/40 border-t border-blue-100 dark:border-blue-900 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-blue-700 dark:text-blue-300">
            연결된 링크: {activeLinkHref}
          </span>
          <a
            href={activeLinkHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline shrink-0"
          >
            새 탭에서 열기
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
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

      {/* 링크 삽입 웹 모달 */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLinkModalOpen(false);
          }}
        >
          <form
            onSubmit={handleConfirmLink}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              링크 추가
            </h3>
            <div className="space-y-3">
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
            <div className="flex items-center justify-end gap-2 pt-1">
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
          </form>
        </div>
      )}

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
