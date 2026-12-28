import { Pause, Play, Repeat, RotateCcw, RotateCw, SkipBack, SkipForward, Square, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePosition, useStage } from '../context/StageContext';
import { clock } from '../services/format';
import type { VideoItem } from '../services/types';
import { Artwork } from './Artwork';

export function VideoRemote({ video }: { video: VideoItem }) {
  const { stage, send, catalog } = useStage();
  const { paused, ended, buffering, error, soundBlocked, duration, loop, playId } = stage.playback;
  const resting = paused || ended;
  const status = error || (ended ? 'Finished' : paused ? 'Paused' : buffering ? 'Loading' : 'Playing on the Holobox');
  const tap = (command: Parameters<typeof send>[0]) => {
    navigator.vibrate?.(8);
    void send(command);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col px-5 pb-4">
      <div className="relative min-h-16 flex-1">
        <Artwork key={video.id} item={video} className="h-full w-full rounded-3xl ring-1 ring-ink/10" />
      </div>
      <div className="mt-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="line-clamp-2 font-display text-xl leading-snug font-light">{video.name}</h1>
          <p className={`mt-1.5 text-sm ${error ? 'text-danger' : 'text-muted'}`} role="status">{status}</p>
        </div>
        <button
          type="button"
          aria-label="Repeat"
          aria-pressed={loop}
          onClick={() => tap({ type: 'video.loop', value: !loop })}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted aria-pressed:bg-ink/12 aria-pressed:text-mint"
        >
          <Repeat className="size-5" />
        </button>
      </div>

      <Scrubber key={playId} duration={duration} />

      <div className="mt-1 flex items-center justify-between">
        <Control label="Previous video" disabled={catalog.videos.length < 2} onClick={() => tap({ type: 'video.previous' })}><SkipBack className="size-6 fill-current" strokeWidth={1.5} /></Control>
        <Control label="Back 10 seconds" onClick={() => tap({ type: 'video.skip', value: -10 })}><Ten><RotateCcw className="size-8" strokeWidth={1.4} /></Ten></Control>
        <button
          type="button"
          aria-label={resting ? 'Play' : 'Pause'}
          onClick={() => tap({ type: resting ? 'video.resume' : 'video.pause' })}
          className="grid size-20 place-items-center rounded-full bg-ink text-canvas shadow-[0_0_3rem_rgb(207_69_133/.28)] transition-transform active:scale-95"
        >
          {resting ? <Play className="ml-1 size-8 fill-current" strokeWidth={0} /> : <Pause className="size-8 fill-current" strokeWidth={0} />}
        </button>
        <Control label="Forward 10 seconds" onClick={() => tap({ type: 'video.skip', value: 10 })}><Ten><RotateCw className="size-8" strokeWidth={1.4} /></Ten></Control>
        <Control label="Next video" disabled={catalog.videos.length < 2} onClick={() => tap({ type: 'video.next' })}><SkipForward className="size-6 fill-current" strokeWidth={1.5} /></Control>
      </div>

      <Volume />
      {soundBlocked && <p className="mb-3 text-center text-sm text-amber">Touch the Holobox once to allow sound.</p>}

      <button type="button" onClick={() => tap({ type: 'video.stop' })} className="flex h-14 shrink-0 items-center justify-center gap-3 rounded-2xl border border-ink/12 bg-ink/6 font-medium active:bg-ink/12">
        <Square className="size-4 fill-current" strokeWidth={0} /> Stop and go back
      </button>
    </div>
  );
}

function Ten({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative grid place-items-center">
      {children}
      <span className="absolute text-[0.6rem] font-semibold">10</span>
    </span>
  );
}

function Control({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="grid size-13 place-items-center rounded-full active:bg-ink/10 disabled:opacity-30">
      {children}
    </button>
  );
}

function Scrubber({ duration }: { duration: number }) {
  const { send } = useStage();
  const position = usePosition();
  const [held, setHeld] = useState<number | null>(null);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(release.current), []);
  const value = held ?? position;

  const commit = async () => {
    if (held === null) return;
    await send({ type: 'video.seek', value: held });
    release.current = setTimeout(() => setHeld(null), 150);
  };
  return (
    <div className="mt-2">
      <input
        type="range"
        className="range"
        aria-label="Position"
        aria-valuetext={`${clock(value)} of ${clock(duration)}`}
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(value, duration || 1)}
        disabled={!duration}
        style={{ '--fill': `${duration ? (value / duration) * 100 : 0}%` } as React.CSSProperties}
        onChange={(event) => {
          clearTimeout(release.current);
          setHeld(Number(event.target.value));
        }}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <div className="-mt-1.5 flex justify-between text-xs text-muted tabular-nums">
        <span>{clock(value)}</span>
        <span>{clock(duration)}</span>
      </div>
    </div>
  );
}

function Volume() {
  const { stage, send } = useStage();
  const { volume, muted } = stage.playback;
  const [held, setHeld] = useState<number | null>(null);
  const sent = useRef(0);
  const value = held ?? (muted ? 0 : volume);
  const Icon = value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2;
  return (
    <div className="my-1 flex items-center gap-2">
      <button type="button" aria-label={muted ? 'Turn sound on' : 'Mute'} onClick={() => send({ type: 'video.mute', value: !muted })} className="-ml-2 grid size-11 shrink-0 place-items-center text-muted">
        <Icon className="size-5" />
      </button>
      <input
        type="range"
        className="range"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.01}
        value={value}
        style={{ '--fill': `${value * 100}%` } as React.CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          setHeld(next);
          if (Date.now() - sent.current > 80) {
            sent.current = Date.now();
            void send({ type: 'video.volume', value: next });
          }
        }}
        onPointerUp={async () => {
          if (held !== null) await send({ type: 'video.volume', value: held });
          setHeld(null);
        }}
        onKeyUp={async () => {
          if (held !== null) await send({ type: 'video.volume', value: held });
          setHeld(null);
        }}
      />
    </div>
  );
}
