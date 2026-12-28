import { ArrowLeft, ExternalLink, RotateCw } from 'lucide-react';
import { useStage } from '../context/StageContext';
import type { AppItem } from '../services/types';
import { Artwork } from './Artwork';
import { Touchpad } from './Touchpad';

export function AppRemote({ app }: { app: AppItem }) {
  const { stage, send, presence } = useStage();
  const { status, message, viaBridge, mode } = stage.app;
  const text = {
    idle: '', checking: 'Opening', loading: 'Opening', slow: 'Still loading', ready: 'Open on the Holobox',
    unreachable: message, blocked: 'Touch “Open project” on the Holobox once to allow new windows.',
    detached: 'This project opened in a separate window. Close that window on the Holobox when you finish.',
  }[status];
  const problem = status === 'unreachable' || status === 'blocked' || status === 'detached';
  const touchpad = presence.touchpad && (status === 'ready' || status === 'slow') && (mode === 'embed' || viaBridge);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 pb-4">
      <div className="flex items-center gap-4">
        <Artwork item={app} className="aspect-[4/3] w-24 shrink-0 rounded-2xl ring-1 ring-ink/10" />
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 font-display text-lg leading-snug font-light">{app.name}</h1>
          <p className={`mt-1 text-sm leading-snug ${problem ? 'text-amber' : 'text-muted'}`} role="status">{text}</p>
        </div>
      </div>

      {touchpad ? (
        <Touchpad />
      ) : (
        <div className="grid flex-1 place-content-center gap-4 px-6 text-center leading-relaxed text-muted">
          {status === 'unreachable' ? (
            <button type="button" onClick={() => send({ type: 'app.open', id: app.id, force: true })} className="h-13 rounded-2xl bg-ink px-6 font-medium text-canvas">
              Open it anyway
            </button>
          ) : (
            !problem &&
            status === 'ready' && (
              <>
                <p>Use the project on the Holobox screen, or open it on this phone.</p>
                <a
                  href={app.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mx-auto flex h-12 items-center gap-2 rounded-2xl border border-ink/15 bg-ink/6 px-5 text-sm font-medium text-ink active:bg-ink/12"
                >
                  <ExternalLink className="size-4" /> Open on this phone
                </a>
              </>
            )
          )}
        </div>
      )}

      <div className="flex gap-2.5">
        <button type="button" onClick={() => send({ type: 'view', view: 'apps' })} className="flex h-14 flex-1 items-center justify-center gap-3 rounded-2xl bg-ink font-medium text-canvas active:bg-ink/80">
          <ArrowLeft className="size-5" /> All applications
        </button>
        <button type="button" onClick={() => send({ type: 'app.reload' })} aria-label="Reload project" className="grid size-14 place-items-center rounded-2xl border border-ink/12 bg-ink/6 active:bg-ink/12">
          <RotateCw className="size-5" />
        </button>
      </div>
    </div>
  );
}
