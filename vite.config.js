import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { loadConfig } from './server/config.js';

const target = `http://localhost:${loadConfig().port}`;
const served = ['/api', '/videos', '/thumbnails', '/captured', '/apps', '/brand'];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The server owns public/. It checks sign-in first, and new files appear without a rebuild.
  publicDir: false,
  server: {
    host: true,
    proxy: { ...Object.fromEntries(served.map((path) => [path, target])), '/socket.io': { target, ws: true } },
  },
});
