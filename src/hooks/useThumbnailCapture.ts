import { useEffect, useRef } from 'react';
import type { VideoItem } from '../services/types';

const once = (target: HTMLVideoElement, name: string) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 15_000);
    target.addEventListener(name, () => (clearTimeout(timer), resolve()), { once: true });
    target.addEventListener('error', () => (clearTimeout(timer), reject(new Error('unplayable'))), { once: true });
  });

/** Average brightness, from 0 to 255. Finds the black frames many videos start with. */
function brightness(context: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = context.getImageData(0, 0, width, height);
  let sum = 0;
  let samples = 0;
  for (let index = 0; index < data.length; index += 4 * 97) {
    sum += (data[index] + data[index + 1] + data[index + 2]) / 3;
    samples += 1;
  }
  return sum / samples;
}

async function capture(video: VideoItem) {
  const player = document.createElement('video');
  player.muted = true;
  player.preload = 'auto';
  player.src = video.src;
  try {
    await once(player, 'loadeddata');
    const scale = Math.min(1, 960 / Math.max(player.videoWidth, player.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(player.videoWidth * scale);
    canvas.height = Math.round(player.videoHeight * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const moment of [0.2, 0.45, 0.7]) {
      const seeked = once(player, 'seeked');
      player.currentTime = Math.min(player.duration || 0, 600) * moment;
      await seeked;
      context.drawImage(player, 0, 0, canvas.width, canvas.height);
      if (brightness(context, canvas.width, canvas.height) > 24) break;
    }
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (image) await fetch(`/api/captures/${video.captureKey}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: image });
  } finally {
    player.removeAttribute('src');
    player.load();
  }
}

/** Makes a picture for each video that has none, one at a time, while no video or project is open. */
export function useThumbnailCapture(videos: VideoItem[], idle: boolean) {
  const tried = useRef(new Set<string>());
  const busy = useRef(false);
  const latest = useRef({ videos, idle });
  latest.current = { videos, idle };

  useEffect(() => {
    if (!idle || busy.current) return;
    const run = async () => {
      busy.current = true;
      for (;;) {
        const next = latest.current.idle && latest.current.videos.find((video) => !video.thumbnail && !tried.current.has(video.captureKey));
        if (!next) break;
        tried.current.add(next.captureKey);
        await capture(next).catch((error) => console.warn(`No picture could be taken from ${next.name}:`, error.message));
      }
      busy.current = false;
    };
    const timer = setTimeout(run, 800);
    return () => clearTimeout(timer);
  }, [videos, idle]);
}
