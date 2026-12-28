import { TriangleAlert, VolumeX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useOwnStage, useStage } from '../context/StageContext';
import type { StageState, VideoItem } from '../services/types';

/** Follows the shared state and reports back what the video is really doing. */
function useSyncedVideo(video: VideoItem, stage: StageState, active: boolean) {
  const { socket } = useStage();
  const element = useRef<HTMLVideoElement>(null);
  const state = useRef(stage.playback);
  state.current = stage.playback;
  const activeNow = useRef(active);
  activeNow.current = active;
  const local = useRef({ buffering: true, error: '', soundBlocked: false, seekId: -1 });
  const { playId, paused, seekId, volume, muted, loop, ended, soundBlocked } = stage.playback;

  const report = useCallback(() => {
    const player = element.current;
    if (!player || state.current.playId !== playId) return;
    socket.volatile.emit('playback', {
      playId,
      seekId: local.current.seekId,
      position: player.currentTime,
      duration: Number.isFinite(player.duration) ? player.duration : 0,
      ended: player.ended,
      buffering: local.current.buffering,
      error: local.current.error,
      soundBlocked: local.current.soundBlocked,
    });
  }, [socket, playId]);

  const start = useCallback(async () => {
    const player = element.current;
    if (!player) return;
    try {
      await player.play();
    } catch (error) {
      if ((error as DOMException).name !== 'NotAllowedError' || state.current.paused) return;
      // The browser wants a touch before it allows sound. Playing silently beats a still picture.
      player.muted = true;
      local.current.soundBlocked = true;
      await player.play().catch(() => {});
    }
    report();
  }, [report]);

  // A new video, or the same one after this page was reloaded: carry on from the shared position.
  useEffect(() => {
    const player = element.current!;
    const { position, seekId: currentSeek } = state.current;
    local.current = { buffering: true, error: '', soundBlocked: false, seekId: currentSeek };
    player.src = video.src;
    if (position > 0.5) player.currentTime = position;
    return () => {
      player.removeAttribute('src');
      player.load();
    };
  }, [playId, video.src]);

  useEffect(() => {
    if (seekId === local.current.seekId) return;
    local.current.seekId = seekId;
    element.current!.currentTime = state.current.seekTo;
    report();
  }, [seekId, report]);

  useEffect(() => {
    if (ended) return;
    if (paused || !active) element.current!.pause();
    else void start();
  }, [paused, active, ended, seekId, playId, video.src, start]);

  useEffect(() => {
    const player = element.current!;
    player.volume = volume;
    player.loop = loop;
    if (!soundBlocked) local.current.soundBlocked = false;
    player.muted = muted || soundBlocked;
  }, [volume, muted, loop, soundBlocked, playId]);

  useEffect(() => {
    const player = element.current!;
    const update = (change: Partial<typeof local.current>) => () => {
      Object.assign(local.current, change);
      report();
    };
    const handlers: Record<string, () => void> = {
      playing: update({ buffering: false }),
      canplay: update({ buffering: false }),
      waiting: update({ buffering: true }),
      loadedmetadata: report,
      seeked: report,
      ended: report,
      error: () => player.getAttribute('src') && update({ buffering: false, error: 'This video cannot be played here. Save it as an MP4 with H.264 video.' })(),
      // The browser paused by itself, for example because sound was switched on without a touch.
      pause: () => {
        if (activeNow.current && !state.current.paused && !player.ended && !player.error) void start();
      },
    };
    for (const [name, handler] of Object.entries(handlers)) player.addEventListener(name, handler);
    const timer = setInterval(report, 500);
    return () => {
      for (const [name, handler] of Object.entries(handlers)) player.removeEventListener(name, handler);
      clearInterval(timer);
    };
  }, [report, start]);

  return element;
}

export function VideoStage({ video }: { video: VideoItem }) {
  const { send } = useStage();
  const { stage, active } = useOwnStage((next) => next.view === 'player' && next.videoId === video.id);
  const { playback } = stage;
  const { paused, error, buffering, soundBlocked } = playback;
  const element = useSyncedVideo(video, stage, active);
  const [touched, setTouched] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const wake = () => {
    setTouched(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setTouched(false), 3000);
  };

  return (
    <div className={`fixed inset-0 overflow-hidden bg-canvas ${touched ? '' : 'cursor-none'}`} onPointerMove={wake} onPointerDown={wake}>
      {video.thumbnail && <img src={video.thumbnail} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-3xl" />}
      <video ref={element} playsInline preload="auto" className="absolute inset-0 h-full w-full object-contain" />

      <AnimatePresence>
        {error && (
          <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 grid place-content-center justify-items-center gap-5 bg-canvas/90 px-16 text-center">
            <TriangleAlert className="size-12 text-amber" strokeWidth={1.25} />
            <h1 className="font-display text-[1.8rem] font-light">{video.name}</h1>
            <p className="max-w-lg text-[1.1rem] leading-relaxed text-muted">{error}</p>
            <button type="button" onClick={() => send({ type: 'video.stop' })} className="mt-2 h-13 rounded-full bg-ink px-7 font-medium text-canvas">
              Back to videos
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {buffering && !paused && !error && (
        <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden" role="status" aria-label="Loading video">
          <div className="sweep h-full w-1/3 bg-gradient-to-r from-transparent via-ice to-transparent" />
        </div>
      )}
      {soundBlocked && !error && (
        <button
          type="button"
          onClick={() => send({ type: 'video.mute', value: false })}
          className="absolute top-8 left-1/2 flex h-13 -translate-x-1/2 items-center gap-3 rounded-full border border-ink/10 bg-white/90 shadow-xl px-6"
        >
          <VolumeX className="size-5" /> Touch here to turn on sound
        </button>
      )}
    </div>
  );
}
