'use client';

import { useEffect, useRef } from 'react';

interface BackEntry {
  id: string;
  onBack: () => void;
  isOpenRef: { current: boolean };
  wasPopped: boolean;
  repush: () => void;
}

const stack: BackEntry[] = [];
const allMounted = new Set<BackEntry>();
let ignorePopCount = 0;
let listenerAttached = false;
let seq = 0;

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  listenerAttached = true;

  window.addEventListener('popstate', () => {
    if (ignorePopCount > 0) {
      ignorePopCount -= 1;
      return;
    }

    const top = stack.pop();
    if (!top) return;

    top.wasPopped = true;
    top.onBack();
  });
}

function repushStaleOpenEntries() {
  if (typeof window === 'undefined') return;
  setTimeout(() => {
    if (stack.length > 0) return;
    for (const entry of allMounted) {
      if (entry.isOpenRef.current && entry.wasPopped) {
        entry.repush();
      }
    }
  }, 60);
}

/**
 * Registers a UI layer (modal, drawer, note detail/compose view) with the browser
 * history stack so that pressing the mobile hardware back button closes the topmost
 * layer instead of exiting the app/PWA.
 */
export function useBackHandler(isOpen: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    onBackRef.current = onBack;
    isOpenRef.current = isOpen;
  });

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    ensureListener();

    const id = `webnote-layer-${++seq}`;
    const entry: BackEntry = {
      id,
      onBack: () => onBackRef.current(),
      isOpenRef,
      wasPopped: false,
      repush: () => {
        if (!entry.isOpenRef.current) return;
        if (stack.some((e) => e.id === entry.id)) return;
        entry.wasPopped = false;
        stack.push(entry);
        window.history.pushState(
          { ...(window.history.state || {}), __webNoteLayer: entry.id },
          ''
        );
      },
    };

    allMounted.add(entry);
    stack.push(entry);
    window.history.pushState(
      { ...(window.history.state || {}), __webNoteLayer: id },
      ''
    );

    return () => {
      allMounted.delete(entry);
      const idx = stack.findIndex((e) => e.id === id);
      if (idx !== -1) {
        stack.splice(idx, 1);
      }

      if (!entry.wasPopped) {
        ignorePopCount += 1;
        window.history.back();
      }

      repushStaleOpenEntries();
    };
  }, [isOpen]);
}
