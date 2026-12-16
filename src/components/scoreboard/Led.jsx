import { forwardRef, memo, useImperativeHandle, useRef } from 'react';
import { segmentOn } from '../../../shared/scoreboard/digits.js';

// Chamfered segments. Ghost (off) pieces stay visible, as on an LED module.
const SEGMENTS = [
  '28,14 112,14 126,28 112,42 28,42 14,28',
  '116,48 130,62 130,104 116,118 102,104 102,62',
  '116,128 130,142 130,184 116,198 102,184 102,142',
  '28,204 112,204 126,218 112,232 28,232 14,218',
  '24,128 38,142 38,184 24,198 10,184 10,142',
  '24,48 38,62 38,104 24,118 10,104 10,62',
  '28,114 112,114 126,128 112,142 28,142 14,128',
];

function Digit({ char }) {
  const on = segmentOn(char || ' ');
  return (
    <svg className="led" viewBox="0 0 140 246" aria-hidden="true">
      {SEGMENTS.map((points, index) => (
        <polygon key={index} className="seg" points={points} data-on={on[index] ? '1' : '0'} />
      ))}
    </svg>
  );
}

export const LedNumber = memo(function LedNumber({ chars, tone, className = '' }) {
  return (
    <span className={`led-row led-${tone} ${className}`.trim()}>
      {chars.map((char, index) => (
        <Digit key={`${index}-${chars.length}`} char={char} />
      ))}
    </span>
  );
});

function DigitShell() {
  return (
    <svg className="led" viewBox="0 0 140 246" data-slot="" aria-hidden="true">
      {SEGMENTS.map((points, index) => (
        <polygon key={index} className="seg" points={points} data-on="0" />
      ))}
    </svg>
  );
}

export const ClockReadout = memo(forwardRef(function ClockReadout({ tone, mode }, ref) {
  const rootRef = useRef(null);
  const cache = useRef(null);

  useImperativeHandle(ref, () => ({
    setChars(chars, tenths) {
      const root = rootRef.current;
      if (!root) return;
      if (!cache.current) {
        cache.current = [...root.querySelectorAll('[data-slot]')].map((svg) => [...svg.querySelectorAll('.seg')]);
      }
      for (let index = 0; index < chars.length; index += 1) {
        const on = segmentOn(chars[index] || ' ');
        const segs = cache.current[index];
        if (!segs) continue;
        for (let bit = 0; bit < 7; bit += 1) {
          const next = on[bit] ? '1' : '0';
          if (segs[bit].dataset.on !== next) segs[bit].dataset.on = next;
        }
      }
      if (tenths != null) {
        const flag = tenths ? '1' : '0';
        if (root.dataset.tenths !== flag) root.dataset.tenths = flag;
      }
    },
  }), []);

  if (mode === 'shot') {
    return (
      <span className={`led-row led-${tone}`} ref={rootRef}>
        <DigitShell />
        <DigitShell />
      </span>
    );
  }

  return (
    <span className={`led-row led-${tone} led-clock`} ref={rootRef} data-tenths="0">
      <DigitShell />
      <DigitShell />
      <span className="led-colon" aria-hidden="true"><i /><i /></span>
      <DigitShell />
      <DigitShell />
      <span className="led-dot" aria-hidden="true" />
      <span className="led-tenth"><DigitShell /></span>
    </span>
  );
}));
