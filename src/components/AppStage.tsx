import { ArrowLeft, ExternalLink, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useOwnStage, useStage } from '../context/StageContext';
import type { AppItem, StageState } from '../services/types';
import { Artwork } from './Artwork';

/** Opens projects that refuse embedding in their own tab, when the browser control is not available. */
function useProjectWindow(app: AppItem, stage: StageState, active: boolean) {
  const { socket } = useStage();
  const { openId, mode, status, viaBridge } = stage.app;
  const opened = useRef<{ window: Window; at: number } | null>(null);
  const report = useCallback((next: string) => socket.emit('app-status', { openId, status: next }), [socket, openId]);

  const open = useCallback(() => {
    const view = window.open(new URL(app.url, location.href).href, 'holobox-project');
    opened.current = view ? { window: view, at: Date.now() } : null;
    report(view ? 'ready' : 'blocked');
  }, [app.url, report]);

  useEffect(() => {
    if (active && mode === 'window' && !viaBridge && status === 'loading' && !opened.current) open();
  }, [active, mode, viaBridge, status, open]);

  useEffect(() => {
    if (mode !== 'window' || viaBridge) return;
    const timer = setInterval(() => {
      if (!opened.current?.window.closed) return;
      // Some sites cut the link to the page that opened them, which looks like closing at once.
      const early = Date.now() - opened.current.at < 4000;
      opened.current = null;
      report(early ? 'detached' : 'closed');
    }, 700);
    return () => clearInterval(timer);
  }, [mode, viaBridge, report]);

  // Close as soon as the stage moves on. This page is hidden behind the window, where fade-out
  // animations stand still, so waiting for this component to be removed would wait forever.
  const close = useCallback(() => {
    opened.current?.window.close();
    opened.current = null;
    window.focus();
  }, []);
  useEffect(() => {
    if (!active) close();
  }, [active, close]);
  useEffect(() => close, [openId, close]);
  return open;
}

export function AppStage({ app }: { app: AppItem }) {
  const { send, socket } = useStage();
  const { stage, active } = useOwnStage((next) => next.view === 'app' && next.appId === app.id);
  const { openId, mode, status, message } = stage.app;
  const openWindow = useProjectWindow(app, stage, active);
  const report = (next: string) => socket.emit('app-status', { openId, status: next });
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const onMic = (payload: { topic?: string; text?: string }) => {
      if (!app.micTopic || payload?.topic !== app.micTopic) return;
      frame.current?.contentWindow?.postMessage({ __holoboxMic: true, text: payload.text || 'mic-toggle' }, '*');
    };
    socket.on('app-mic', onMic);
    return () => {
      socket.off('app-mic', onMic);
    };
  }, [socket, app.micTopic]);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const portrait = document.documentElement.dataset.orientation === 'portrait';
  const scale = portrait && box.width > 0 && box.width < 1080 ? box.width / 1080 : 1;

  useEffect(() => {
    if (mode !== 'embed' || status !== 'loading') return;
    const timer = setTimeout(() => socket.emit('app-status', { openId, status: 'slow' }), 12_000);
    return () => clearTimeout(timer);
  }, [mode, status, openId, socket]);

  const back = () => send({ type: 'view', view: 'apps' });
  const running = mode === 'embed' && status === 'ready';

  return (
    <div ref={container} className="fixed inset-0 overflow-hidden bg-canvas">
      {mode === 'embed' && (
        <iframe
          ref={frame}
          key={openId}
          src={app.micTopic ? `/app-proxy/${app.id}/${new URL(app.url, location.href).search}` : app.url}
          title={app.name}
          onLoad={() => report('ready')}
          allow="autoplay *; fullscreen *; camera *; microphone *; display-capture; geolocation; gyroscope; accelerometer; magnetometer; xr-spatial-tracking; gamepad; clipboard-write"
          style={scale < 1 ? { width: 1080, height: Math.ceil(box.height / scale), transform: `scale(${scale})`, transformOrigin: 'top left' } : undefined}
          className={scale < 1 ? 'absolute top-0 left-0 border-0 bg-white' : 'absolute inset-0 h-full w-full border-0 bg-white'}
        />
      )}

      <AnimatePresence>
        {!running && (
          <motion.div
            key="plate"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 grid place-content-center justify-items-center bg-canvas px-12 text-center"
          >
            <div className="absolute inset-0 opacity-40 blur-3xl">
              <Artwork item={app} className="h-full w-full" />
            </div>
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} className="relative grid justify-items-center">
              <Artwork item={app} className="aspect-[16/10] w-[24rem] rounded-[1.6rem] shadow-2xl ring-1 ring-ink/20" />
              <h1 className="mt-9 font-display text-[2.4rem] leading-tight font-extralight">{app.name}</h1>
              {status === 'unreachable' ? (
                <Message icon={<WifiOff className="size-5" />} text={`${message} Check the internet connection and the link.`}>
                  <Action onClick={() => send({ type: 'app.reload' })} primary>Try again</Action>
                  <Action onClick={() => send({ type: 'app.open', id: app.id, force: true })}>Open anyway</Action>
                  <Action onClick={back}>Back</Action>
                </Message>
              ) : status === 'blocked' ? (
                <Message text="This project opens in its own window. The browser needs one touch here to allow it.">
                  <Action onClick={openWindow} primary><ExternalLink className="size-5" /> Open project</Action>
                  <Action onClick={back}>Back</Action>
                </Message>
              ) : mode === 'window' && (status === 'ready' || status === 'detached') ? (
                <Message text="Running in its own window.">
                  <Action onClick={back}><ArrowLeft className="size-5" /> Back to applications</Action>
                </Message>
              ) : (
                <>
                  <div className="mt-8 h-0.5 w-56 overflow-hidden rounded-full bg-ink/15" role="status" aria-label="Opening project">
                    <div className="sweep h-full w-1/3 rounded-full bg-gradient-to-r from-ice to-mint" />
                  </div>
                  <p className="mt-5 h-6 text-ink/75">{status === 'slow' ? 'Still loading. This one takes a little longer.' : ''}</p>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {running && (
        <motion.button
          type="button"
          initial={{ y: '-100%' }}
          animate={{ y: 0 }}
          transition={{ delay: 0.6, duration: 0.6 }}
          onClick={back}
          className="group absolute top-0 left-1/2 flex h-9 -translate-x-1/2 items-center gap-2 rounded-b-2xl border border-t-0 border-ink/20 bg-white/85 px-5 text-[0.85rem] text-ink opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100"
        >
          <ArrowLeft className="size-4" /> Applications
        </motion.button>
      )}
    </div>
  );
}

function Message({ icon, text, children }: { icon?: React.ReactNode; text: string; children: React.ReactNode }) {
  return (
    <>
      <p className="mt-5 flex max-w-xl items-center gap-3 text-[1.1rem] leading-relaxed text-ink/80">{icon && <span className="shrink-0">{icon}</span>}{text}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
    </>
  );
}

function Action({ primary, onClick, children }: { primary?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-13 items-center gap-2.5 rounded-full px-7 font-medium transition ${primary ? 'bg-ink text-canvas hover:bg-ink/85' : 'border border-ink/25 hover:bg-ink/10'}`}
    >
      {children}
    </button>
  );
}
