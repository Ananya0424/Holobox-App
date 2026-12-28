import { CornerDownLeft, Delete, Keyboard, MousePointer2, X } from 'lucide-react';
import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { useStage } from '../context/StageContext';

/** One finger moves the pointer, two fingers scroll, a tap clicks. The strip on the right scrolls with a thumb. */
export function Touchpad() {
  const { point } = useStage();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, startedAt: 0, count: 0 });

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!fingers.current.size) gesture.current = { moved: 0, startedAt: event.timeStamp, count: 0 };
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.count = Math.max(gesture.current.count, fingers.current.size);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const last = fingers.current.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    if (!dx && !dy) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    const two = fingers.current.size > 1;
    // With two fingers both report the same movement, so each counts for half.
    point({ kind: two ? 'scroll' : 'move', dx: two ? dx / 2 : dx, dy: two ? dy / 2 : dy });
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(event.pointerId) || fingers.current.size || event.type === 'pointercancel') return;
    const { moved, startedAt, count } = gesture.current;
    if (count === 1 && moved < 8 && event.timeStamp - startedAt < 350) {
      navigator.vibrate?.(8);
      point({ kind: 'tap' });
    }
  };
  const strip = useRef<number | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text) point({ kind: 'text', text });
    else point({ kind: 'key', key: 'Enter' });
    setText('');
  };

  return (
    <div className="flex min-h-48 flex-1 flex-col gap-3">
      <div className="flex min-h-0 flex-1 gap-2">
        <div
          role="application"
          aria-label="Touchpad. Slide to move the pointer, tap to click."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className="glass relative grid flex-1 touch-none place-content-center justify-items-center gap-3 overflow-hidden rounded-3xl text-center text-muted select-none active:border-ink/25"
        >
          <MousePointer2 className="size-6" strokeWidth={1.4} />
          <p className="px-6 text-sm leading-relaxed">Slide to move, tap to click</p>
        </div>
        <div
          role="application"
          aria-label="Scroll strip"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            strip.current = event.clientY;
          }}
          onPointerMove={(event) => {
            if (strip.current === null) return;
            point({ kind: 'scroll', dx: 0, dy: event.clientY - strip.current });
            strip.current = event.clientY;
          }}
          onPointerUp={() => (strip.current = null)}
          onPointerCancel={() => (strip.current = null)}
          className="glass grid w-14 touch-none place-items-center rounded-3xl text-xs text-muted select-none"
        >
          <span className="[writing-mode:vertical-rl]">Scroll</span>
        </div>
      </div>
      {typing ? (
        <form onSubmit={submit} className="flex gap-2">
          <input
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Type for the Holobox"
            aria-label="Text to type on the Holobox"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-2xl border border-ink/10 bg-sunken px-4 text-base outline-none placeholder:text-muted"
          />
          <PadButton label="Delete a letter" onClick={() => point({ kind: 'key', key: 'Backspace' })}><Delete className="size-5" /></PadButton>
          <PadButton label={text ? 'Send text' : 'Press Enter'} submit><CornerDownLeft className="size-5" /></PadButton>
          <PadButton label="Close keyboard" onClick={() => setTyping(false)}><X className="size-5" /></PadButton>
        </form>
      ) : (
        <button type="button" onClick={() => setTyping(true)} className="flex h-12 items-center justify-center gap-2.5 rounded-2xl border border-ink/10 text-muted active:bg-ink/5">
          <Keyboard className="size-5" /> Type text
        </button>
      )}
    </div>
  );
}

function PadButton({ label, submit, onClick, children }: { label: string; submit?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button type={submit ? 'submit' : 'button'} aria-label={label} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-2xl border border-ink/10 active:bg-ink/10">
      {children}
    </button>
  );
}
