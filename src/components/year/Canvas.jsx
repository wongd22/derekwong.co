import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import {
  MAX_SCALE,
  OVERVIEW_SCALE,
  clampPan,
  fitTransform,
  frameTransform,
  pinchTransform,
  zoomAt,
} from '../../../shared/year/view.js';

const CanvasContext = createContext(null);

export function useYearCanvas() {
  return useContext(CanvasContext);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const Canvas = forwardRef(function Canvas({ children, layoutKey, locked, label, onView, id }, ref) {
  const viewportRef = useRef(null);
  const boardRef = useRef(null);
  const viewRef = useRef({ x: 0, y: 0, scale: 1 });
  const modeRef = useRef('fit');
  const limitsRef = useRef({ min: 0.05 });
  const dragRef = useRef(false);
  const pointersRef = useRef(new Map());
  const gestureRef = useRef(null);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;

  function metrics() {
    const view = viewportRef.current;
    const board = boardRef.current;
    if (!view || !board) return null;
    return {
      viewW: view.clientWidth,
      viewH: view.clientHeight,
      boardW: board.offsetWidth,
      boardH: board.offsetHeight,
    };
  }

  function write(next, settle) {
    const board = boardRef.current;
    if (!board) return;
    board.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
    board.classList.toggle('is-settling', Boolean(settle));
    board.classList.toggle('is-overview', next.scale < OVERVIEW_SCALE);
    board.classList.add('is-ready');
  }

  function commit(next, settle) {
    viewRef.current = next;
    write(next, settle);
    onViewRef.current?.({ scale: next.scale, min: limitsRef.current.min });
  }

  function fit(settle = true) {
    const box = metrics();
    if (!box || box.viewW < 2 || box.boardW < 2) return;
    const fitted = fitTransform({ ...box, pad: 16 });
    limitsRef.current.min = fitted.scale;
    modeRef.current = 'fit';
    commit(clampPan({ ...fitted, ...box, margin: 24 }), settle);
  }

  function zoomBy(factor) {
    const box = metrics();
    if (!box) return;
    const view = viewRef.current;
    const next = zoomAt({
      viewX: view.x,
      viewY: view.y,
      scale: view.scale,
      pointX: box.viewW / 2,
      pointY: box.viewH / 2,
      nextScale: view.scale * factor,
      minScale: limitsRef.current.min,
      maxScale: MAX_SCALE,
    });
    modeRef.current = 'free';
    commit(clampPan({ ...next, ...box, margin: 24 }), true);
  }

  function frame(element) {
    if (!element) return;
    const box = metrics();
    const board = boardRef.current;
    if (!box || !board) return;
    const boardRect = board.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const scale = viewRef.current.scale || 1;
    const next = frameTransform({
      viewW: box.viewW,
      viewH: box.viewH,
      left: (rect.left - boardRect.left) / scale,
      top: (rect.top - boardRect.top) / scale,
      width: element.offsetWidth,
      height: element.offsetHeight,
      pad: 24,
      minScale: limitsRef.current.min,
      maxScale: MAX_SCALE,
    });
    modeRef.current = 'free';
    commit(clampPan({ ...next, ...box, margin: 24 }), true);
  }

  function toView(clientX, clientY) {
    const rect = viewportRef.current.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  useImperativeHandle(ref, () => ({ fit, zoomBy, frame }));

  useLayoutEffect(() => {
    if (modeRef.current === 'fit') fit(false);
    // Fit again when the board's content height changes and the user has not panned away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const observer = new ResizeObserver(() => {
      if (modeRef.current === 'fit') fit(false);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
    // The observer calls the latest fit through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const pointers = pointersRef.current;

    function applyPan(dx, dy) {
      const box = metrics();
      const gesture = gestureRef.current;
      if (!box || !gesture) return;
      commit(clampPan({
        x: gesture.startX + dx,
        y: gesture.startY + dy,
        scale: viewRef.current.scale,
        ...box,
        margin: 24,
      }), false);
    }

    function onDown(event) {
      if (locked || event.button > 0) return;
      dragRef.current = false;
      const point = toView(event.clientX, event.clientY);
      pointers.set(event.pointerId, point);
      const view = viewRef.current;
      gestureRef.current = {
        moved: false,
        startX: view.x,
        startY: view.y,
        origin: point,
        pinch: null,
      };
      if (pointers.size >= 2) beginPinch();
      boardRef.current?.classList.remove('is-settling');
    }

    function beginPinch() {
      const pts = [...pointers.values()];
      if (pts.length < 2 || !gestureRef.current) return;
      const view = viewRef.current;
      gestureRef.current.pinch = {
        startScale: view.scale,
        startX: view.x,
        startY: view.y,
        startMid: midpoint(pts[0], pts[1]),
        startDist: Math.max(distance(pts[0], pts[1]), 1),
      };
      gestureRef.current.moved = true;
      dragRef.current = true;
    }

    function onMove(event) {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, toView(event.clientX, event.clientY));
      const gesture = gestureRef.current;
      const box = metrics();
      if (!gesture || !box) return;
      if (pointers.size >= 2 && gesture.pinch) {
        const pts = [...pointers.values()];
        const next = pinchTransform({
          ...gesture.pinch,
          nextMid: midpoint(pts[0], pts[1]),
          nextDist: distance(pts[0], pts[1]),
          minScale: limitsRef.current.min,
          maxScale: MAX_SCALE,
        });
        modeRef.current = 'free';
        gesture.moved = true;
        dragRef.current = true;
        commit(clampPan({ ...next, ...box, margin: 24 }), false);
        return;
      }
      const current = pointers.get(event.pointerId);
      const dx = current.x - gesture.origin.x;
      const dy = current.y - gesture.origin.y;
      if (Math.hypot(dx, dy) > 8) {
        gesture.moved = true;
        dragRef.current = true;
        modeRef.current = 'free';
      }
      if (!gesture.moved) return;
      applyPan(dx, dy);
    }

    function onUp(event) {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (pointers.size >= 2) beginPinch();
      else if (pointers.size === 1) {
        const [point] = pointers.values();
        const view = viewRef.current;
        gestureRef.current = {
          moved: true,
          startX: view.x,
          startY: view.y,
          origin: point,
          pinch: null,
        };
      } else {
        gestureRef.current = null;
      }
    }

    function onWheel(event) {
      if (locked) return;
      event.preventDefault();
      const box = metrics();
      if (!box) return;
      const view = viewRef.current;
      if (event.ctrlKey || event.metaKey) {
        const point = toView(event.clientX, event.clientY);
        const next = zoomAt({
          viewX: view.x,
          viewY: view.y,
          scale: view.scale,
          pointX: point.x,
          pointY: point.y,
          nextScale: view.scale * Math.exp(-event.deltaY * 0.01),
          minScale: limitsRef.current.min,
          maxScale: MAX_SCALE,
        });
        modeRef.current = 'free';
        commit(clampPan({ ...next, ...box, margin: 24 }), false);
        return;
      }
      modeRef.current = 'free';
      commit(clampPan({
        x: view.x - event.deltaX,
        y: view.y - event.deltaY,
        scale: view.scale,
        ...box,
        margin: 24,
      }), false);
    }

    function onTouchMove(event) {
      if (pointers.size > 0) event.preventDefault();
    }

    function onKey(event) {
      if (event.currentTarget !== event.target || locked) return;
      const box = metrics();
      if (!box) return;
      const view = viewRef.current;
      if (event.key === '0') {
        event.preventDefault();
        fit(true);
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomBy(1.35);
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        zoomBy(1 / 1.35);
        return;
      }
      const step = event.key === 'ArrowLeft' ? [-48, 0]
        : event.key === 'ArrowRight' ? [48, 0]
          : event.key === 'ArrowUp' ? [0, -48]
            : event.key === 'ArrowDown' ? [0, 48]
              : null;
      if (!step) return;
      event.preventDefault();
      modeRef.current = 'free';
      commit(clampPan({
        x: view.x + step[0],
        y: view.y + step[1],
        scale: view.scale,
        ...box,
        margin: 24,
      }), true);
    }

    viewport.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('keydown', onKey);
    return () => {
      viewport.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('keydown', onKey);
    };
    // Gesture listeners read refs so they stay current without rebinding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked]);

  const api = {
    frame,
    scale: () => viewRef.current.scale,
    wasDrag: () => dragRef.current,
  };

  return (
    <CanvasContext.Provider value={api}>
      <div
        id={id}
        ref={viewportRef}
        className={`year-viewport${locked ? ' is-locked' : ''}`}
        tabIndex={0}
        role="group"
        aria-label={label}
      >
        <div ref={boardRef} className="year-board">
          {children}
        </div>
      </div>
    </CanvasContext.Provider>
  );
});

export default Canvas;
