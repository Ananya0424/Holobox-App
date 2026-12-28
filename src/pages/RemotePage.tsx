import { AppWindow, ChevronRight, Clapperboard, FolderPen, House, Lock, LogOut, Menu, MonitorOff, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { AppRemote } from '../components/AppRemote';
import { Artwork } from '../components/Artwork';
import { RemoteList } from '../components/RemoteList';
import { VideoRemote } from '../components/VideoRemote';
import { useStage } from '../context/StageContext';
import { signOut } from '../services/api';
import { count } from '../services/format';
import type { Brand as BrandInfo, Item, Section } from '../services/types';

const TABS = [
  { view: 'home', label: 'Home', Icon: House },
  { view: 'apps', label: 'Applications', Icon: AppWindow },
  { view: 'videos', label: 'Videos', Icon: Clapperboard },
] as const;

function RemoteHome({ brand }: { brand: BrandInfo }) {
  const { catalog, send } = useStage();
  const tile = (section: Section, title: string, items: Item[], Icon: typeof AppWindow) => (
    <button
      type="button"
      onClick={() => send({ type: 'view', view: section })}
      className={`glass prism-edge tint-${section} relative flex min-h-28 flex-1 flex-col justify-end overflow-hidden rounded-[1.75rem] p-5 text-left transition-transform duration-200 active:scale-[.98]`}
    >
      <span className="absolute inset-0" style={{ background: 'radial-gradient(90% 90% at 100% 0%, color-mix(in srgb, var(--from) 24%, transparent), transparent)' }} />
      <span className="absolute top-5 right-5 flex -space-x-7 [@media(max-height:640px)]:hidden" aria-hidden>
        {items.slice(0, 3).map((item) => (
          <Artwork key={item.id} item={item} className="aspect-[4/3] w-20 rounded-xl shadow-lg ring-1 ring-ink/20" />
        ))}
      </span>
      <Icon className="relative mb-auto size-8" strokeWidth={1.4} style={{ color: 'var(--from)' }} />
      <span className="relative flex items-end justify-between">
        <span>
          <span className="block font-display text-xl font-light">{title}</span>
          <span className="mt-1 block text-muted">{count(items.length, section === 'videos' ? 'video' : 'project')}</span>
        </span>
        <ChevronRight className="size-6 text-muted" />
      </span>
    </button>
  );
  return (
    <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-4">
      <div className="pt-3 pb-4">
        <h1 className="font-display text-[1.7rem] leading-tight font-extralight">Interactive Demo Stage</h1>
        <p className="mt-2 text-muted [@media(max-height:640px)]:hidden">Tap Applications or Videos to control {brand.companyName}.</p>
      </div>
      {tile('apps', 'Applications', catalog.apps, AppWindow)}
      {tile('videos', 'Videos', catalog.videos, Clapperboard)}
    </div>
  );
}

function MenuSheet({ onClose, onSignedOut }: { onClose: () => void; onSignedOut: () => void }) {
  const { send, catalog } = useStage();
  const row = 'flex h-15 w-full items-center gap-4 rounded-2xl px-4 text-left active:bg-ink/8';
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 z-20 flex items-end bg-ink/35">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        onClick={(event) => event.stopPropagation()}
        className="w-full rounded-t-[1.75rem] border-t border-ink/12 bg-sunken px-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {catalog.issues.length > 0 && (
          <div className="mx-1 mb-3 rounded-2xl bg-amber/10 p-4 text-sm leading-relaxed text-amber">
            <p className="font-medium">Some content could not be loaded</p>
            {catalog.issues.map((issue) => <p key={issue} className="mt-1 break-words">{issue}</p>)}
          </div>
        )}
        <a href="/admin" target="_blank" className={row} onClick={onClose}>
          <FolderPen className="size-5 text-muted" /> Manage videos and links
        </a>
        <button type="button" className={row} onClick={() => { void send({ type: 'lock' }); onClose(); }}>
          <Lock className="size-5 text-muted" /> Lock the Holobox
        </button>
        <button type="button" className={row} onClick={() => signOut().then(onSignedOut, onSignedOut)}>
          <LogOut className="size-5 text-muted" /> Disconnect this phone
        </button>
        <button type="button" onClick={onClose} className="mt-2 h-14 w-full rounded-2xl bg-ink/8 font-medium">Close</button>
      </motion.div>
    </motion.div>
  );
}

export function RemotePage({ brand, onSignedOut }: { brand: BrandInfo; onSignedOut: () => void }) {
  const { stage, catalog, presence, connected, notice, send } = useStage();
  const [menu, setMenu] = useState(false);
  const { view } = stage;
  const video = view === 'player' ? catalog.videos.find((item) => item.id === stage.videoId) : undefined;
  const app = view === 'app' ? catalog.apps.find((item) => item.id === stage.appId) : undefined;
  const scene = video ? 'player' : app ? 'app' : view === 'videos' || view === 'apps' ? view : 'home';
  const tab = scene === 'player' ? 'videos' : scene === 'app' ? 'apps' : scene;
  const live = connected && presence.display;

  return (
    <main className="fixed inset-0 flex h-dvh flex-col bg-[radial-gradient(110%_34%_at_50%_0%,rgb(143_208_255/.35),transparent)] pt-[env(safe-area-inset-top)]">
      <header className="flex h-16 shrink-0 items-center justify-between pr-2 pl-5">
        <p role="status" className={`flex items-center gap-3 font-medium ${live ? '' : 'text-amber'}`}>
          {live ? <span className="size-2.5 rounded-full bg-mint shadow-[0_0_.8rem_var(--color-mint)]" /> : connected ? <MonitorOff className="size-5" /> : <WifiOff className="size-5" />}
          {live ? 'Connected to Holobox' : connected ? 'Holobox is not connected' : 'Reconnecting…'}
        </p>
        <button type="button" onClick={() => setMenu(true)} aria-label="Menu" className="grid size-12 place-items-center rounded-full active:bg-ink/8">
          <Menu className="size-5.5" />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        {live ? (
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={scene}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-full min-h-0 flex-col"
            >
              {video ? <VideoRemote video={video} /> : app ? <AppRemote app={app} /> : scene === 'home' ? <RemoteHome brand={brand} /> : <RemoteList section={scene as Section} />}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="grid flex-1 place-content-center gap-3 px-10 text-center">
            <h1 className="font-display text-xl font-light">{connected ? 'Waiting for the Holobox' : 'Finding the Holobox again'}</h1>
            <p className="leading-relaxed text-muted">
              {connected ? 'Open the app on the Holobox and sign in. This phone connects by itself.' : 'Check that this phone is on the same Wi-Fi. Nothing is lost, and the Holobox keeps playing.'}
            </p>
          </div>
        )}
        <AnimatePresence>
          {notice && (
            <motion.p key="notice" role="alert" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute inset-x-5 bottom-4 z-10 rounded-2xl border border-ink/15 bg-raised px-5 py-4 text-center shadow-2xl">
              {notice}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <nav className="grid shrink-0 grid-cols-3 border-t border-ink/8 bg-surface/80 px-2 pt-1.5 pb-[max(.5rem,env(safe-area-inset-bottom))]" aria-label="Holobox screens">
        {TABS.map(({ view: target, label, Icon }) => (
          <button
            key={target}
            type="button"
            disabled={!live}
            aria-current={tab === target ? 'page' : undefined}
            onClick={() => {
              navigator.vibrate?.(8);
              void send({ type: 'view', view: target });
            }}
            className="flex h-15 flex-col items-center justify-center gap-1.5 rounded-2xl text-xs text-muted transition-colors disabled:opacity-40 aria-[current=page]:text-ink"
          >
            <span className={`grid h-7 w-14 place-items-center rounded-full transition-colors ${tab === target ? 'bg-ink/14' : ''}`}>
              <Icon className="size-5" strokeWidth={1.7} />
            </span>
            {label}
          </button>
        ))}
      </nav>
      <AnimatePresence>{menu && <MenuSheet key="menu" onClose={() => setMenu(false)} onSignedOut={onSignedOut} />}</AnimatePresence>
    </main>
  );
}
