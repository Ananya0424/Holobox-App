import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Catalog, Command, PairingInfo, PointerInput, Presence, Role, Section, StageState } from '../services/types';

interface Progress {
  position: number;
  at: number;
}
interface StageValue {
  connected: boolean;
  stage: StageState;
  catalog: Catalog;
  presence: Presence;
  pairing: PairingInfo | null;
  notice: string;
  send: (command: Command) => Promise<boolean>;
  point: (input: PointerInput) => void;
  socket: Socket;
  progress: RefObject<Progress>;
}

const Context = createContext<StageValue | null>(null);

export function useStage() {
  const value = use(Context);
  if (!value) throw new Error('useStage needs a StageProvider');
  return value;
}

interface Props {
  role: Role;
  onSignedOut: () => void;
  waiting: ReactNode;
  children: ReactNode;
}

export function StageProvider({ role, onSignedOut, waiting, children }: Props) {
  const [socket] = useState(() =>
    io({ auth: { role }, transports: ['websocket', 'polling'], reconnectionDelay: 400, reconnectionDelayMax: 2500, autoConnect: false }),
  );
  const [connected, setConnected] = useState(false);
  const [stage, setStage] = useState<StageState | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [presence, setPresence] = useState<Presence>({ display: false, remotes: 0, touchpad: false });
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [notice, setNotice] = useState('');
  const progress = useRef<Progress>({ position: 0, at: 0 });
  const signedOut = useRef(onSignedOut);
  signedOut.current = onSignedOut;

  useEffect(() => {
    const applyStage = (next: StageState) => {
      progress.current = { position: next.playback.position, at: performance.now() };
      setStage(next);
    };
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (error) => {
      if (error.message === 'unauthorized') signedOut.current();
    });
    socket.on('signed-out', () => signedOut.current());
    socket.on('hello', (hello: { stage: StageState; catalog: Catalog; presence: Presence }) => {
      setCatalog(hello.catalog);
      setPresence(hello.presence);
      applyStage(hello.stage);
    });
    socket.on('stage', applyStage);
    socket.on('catalog', setCatalog);
    socket.on('presence', setPresence);
    socket.on('pairing', setPairing);
    socket.on('progress', (next: { position: number }) => {
      progress.current = { position: next.position, at: performance.now() };
    });
    socket.connect();

    // Phones suspend the connection while locked. Reconnect the moment they wake.
    const wake = () => {
      if (document.visibilityState === 'visible' && !socket.connected) socket.disconnect().connect();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [socket]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback(
    async (command: Command) => {
      // Never queue a command: a tap from before a dropout must not fire minutes later.
      if (!socket.connected) {
        setNotice('Not connected yet. Reconnecting…');
        return false;
      }
      try {
        const reply: { ok: boolean; error?: string } = await socket.timeout(4000).emitWithAck('command', command);
        if (!reply.ok) setNotice(reply.error || 'That did not work');
        return reply.ok;
      } catch {
        setNotice('No answer from the demo server. Try again.');
        return false;
      }
    },
    [socket],
  );
  const point = useCallback((input: PointerInput) => void (socket.connected && socket.emit('pointer', input)), [socket]);

  const value = useMemo(
    () => (stage && catalog ? { connected, stage, catalog, presence, pairing, notice, send, point, socket, progress } : null),
    [connected, stage, catalog, presence, pairing, notice, send, point, socket],
  );
  if (!value) return waiting;
  return <Context value={value}>{children}</Context>;
}

/** The playing position, kept moving between the reports that arrive from the Holobox. */
export function usePosition() {
  const { stage, progress, connected, presence } = useStage();
  const { paused, ended, buffering, duration } = stage.playback;
  const running = connected && presence.display && !paused && !ended && !buffering;
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const { position, at } = progress.current;
  // Reports come twice a second, so never run far ahead of the last one.
  const ahead = running ? Math.min(1.5, (performance.now() - at) / 1000) : 0;
  return Math.min(duration || Infinity, position + ahead);
}

/** The items of a section after the shared search and category filter. */
export function useSection(section: Section) {
  const { catalog, stage } = useStage();
  const { category, query } = stage.filters[section];
  return useMemo(() => {
    const all = catalog[section];
    const categories = [...new Set(all.map((item) => item.category).filter(Boolean))].sort();
    const active = categories.includes(category) ? category : '';
    const wanted = query.trim().toLowerCase();
    const items = all.filter(
      (item) => (!active || item.category === active) && (!wanted || `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(wanted)),
    );
    return { all, items, categories, category: active, query };
  }, [catalog, section, category, query]);
}

/**
 * The state for one screen, held still once the stage has moved on. The old screen can then
 * fade out as it was, without reacting to what opens next.
 */
export function useOwnStage(owns: (stage: StageState) => boolean) {
  const { stage } = useStage();
  const last = useRef(stage);
  const active = owns(stage);
  if (active) last.current = stage;
  return { active, stage: last.current };
}
