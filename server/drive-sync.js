import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Downloads missing `.mp4` videos from a public Google Drive folder in the background. */
export async function syncDriveVideos({ driveFolderId, publicDir }) {
  if (!driveFolderId) return;
  const videosDir = path.join(publicDir, 'videos');
  fs.mkdirSync(videosDir, { recursive: true });
  const existing = fs.readdirSync(videosDir).filter((file) => /\.mp4$/i.test(file));
  if (existing.length > 0) return;

  console.log(`Syncing videos from Google Drive folder ${driveFolderId}...`);
  try {
    const html = await (await fetch(`https://drive.google.com/embeddedfolderview?id=${driveFolderId}#list`, { signal: AbortSignal.timeout(15_000) })).text();
    const entries = [...html.matchAll(/id="entry-([^"]+)"[^>]*>.*?<div class="flip-entry-title">([^<]+)<\/div>/gs)]
      .map((match) => ({ id: match[1], name: match[2].replace(/&amp;/g, '&').trim() }))
      .filter((entry) => /\.mp4$/i.test(entry.name));

    for (const { id, name } of entries) {
      const dest = path.join(videosDir, path.basename(name));
      if (fs.existsSync(dest)) continue;
      const tmp = `${dest}.part`;
      try {
        const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, {
          redirect: 'follow',
          signal: AbortSignal.timeout(180_000),
        });
        if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) continue;
        await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
        fs.renameSync(tmp, dest);
      } catch (error) {
        fs.rmSync(tmp, { force: true });
        console.warn(`Drive sync skipped ${name}: ${error.message}`);
      }
    }
    console.log('Google Drive video sync finished.');
  } catch (error) {
    console.warn(`Google Drive video sync failed: ${error.message}`);
  }
}
