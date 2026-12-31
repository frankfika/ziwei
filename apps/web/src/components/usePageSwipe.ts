'use client';

import { useRef, type TouchEvent } from 'react';

/** 月历和解读沿用同一个翻页手势，竖向滚动、选字和缩放留给浏览器。 */
export function usePageSwipe(turn: (delta: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart({ touches }: TouchEvent) {
      start.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd({ changedTouches }: TouchEvent) {
      const origin = start.current;
      start.current = null;
      if (!origin || !changedTouches.length || window.getSelection()?.isCollapsed === false) return;
      const dx = changedTouches[0].clientX - origin.x;
      const dy = changedTouches[0].clientY - origin.y;
      if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) turn(dx < 0 ? 1 : -1);
    },
  };
}
