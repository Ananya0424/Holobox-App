export type Section = 'videos' | 'apps';
export type View = 'home' | Section | 'player' | 'app';
export type Role = 'display' | 'remote' | 'admin';

export interface Item {
  id: string;
  name: string;
  description: string;
  category: string;
  thumbnail: string;
}
export interface VideoItem extends Item {
  src: string;
  file: string;
  size: number;
  captureKey: string;
}
export interface AppItem extends Item {
  url: string;
  openMode: 'auto' | 'embed' | 'window';
  micTopic?: string;
}
export interface Catalog {
  videos: VideoItem[];
  apps: AppItem[];
  issues: string[];
}

export interface Playback {
  playId: number;
  seekId: number;
  seekTo: number;
  paused: boolean;
  ended: boolean;
  buffering: boolean;
  error: string;
  soundBlocked: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  loop: boolean;
}

export type AppStatus = 'idle' | 'checking' | 'loading' | 'ready' | 'slow' | 'blocked' | 'detached' | 'unreachable';

export interface StageState {
  view: View;
  videoId: string | null;
  appId: string | null;
  playback: Playback;
  app: { openId: number; mode: 'embed' | 'window' | null; status: AppStatus; message: string; viaBridge?: boolean };
  filters: Record<Section, { category: string; query: string }>;
  scroll: Record<Section, number>;
  pairingVisible: boolean;
}

export interface Presence {
  display: boolean;
  remotes: number;
  touchpad: boolean;
}
export interface PairingInfo {
  url: string;
  address: string;
  code: string;
}
export interface Brand {
  companyName: string;
  welcomeTitle: string;
  welcomeMessage: string;
  logo: string;
  orientation?: 'auto' | 'portrait' | 'landscape';
}

export type Command =
  | { type: 'view'; view: 'home' | Section }
  | { type: 'video.open'; id: string }
  | { type: 'video.pause' | 'video.resume' | 'video.stop' | 'video.next' | 'video.previous' }
  | { type: 'video.seek' | 'video.skip' | 'video.volume'; value: number }
  | { type: 'video.mute' | 'video.loop'; value: boolean }
  | { type: 'app.open'; id: string; force?: boolean }
  | { type: 'app.reload' }
  | { type: 'filter'; section: Section; category?: string; query?: string }
  | { type: 'pairing'; visible: boolean }
  | { type: 'lock' };

export type PointerInput =
  | { kind: 'move' | 'scroll'; dx: number; dy: number }
  | { kind: 'tap' }
  | { kind: 'text'; text: string }
  | { kind: 'key'; key: 'Enter' | 'Backspace' | 'Tab' | 'Escape' };
