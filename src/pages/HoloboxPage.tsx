import { AppWindow, ArrowRight, ChevronLeft, Clapperboard, Lock, Smartphone, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { Ambient } from '../components/Ambient';
import { AppStage } from '../components/AppStage';
import { Artwork } from '../components/Artwork';
import { Brand } from '../components/Brand';
import { Gallery } from '../components/Gallery';
import { PairingCard } from '../components/PairingCard';
import { VideoStage } from '../components/VideoStage';
import { useStage } from '../context/StageContext';
import { useThumbnailCapture } from '../hooks/useThumbnailCapture';
import { count } from '../services/format';
import type { Brand as BrandInfo, Item, Section } from '../services/types';

const glide = [0.22, 1, 0.36, 1] as const;

/** Three pictures fanned out like cards standing on a stage. */
function Fan({ items }: { items: Item[] }) {
  const shown = items.slice(0, 3);
  return (
    <div className="absolute inset-x-0 top-3 bottom-32 overflow-hidden [container-type:size] portrait:top-2 portrait:bottom-24" aria-hidden>
      <div className="absolute inset-0 [perspective:70rem]">
        {shown.map((item, index) => {
          const place = index - (shown.length - 1) / 2;
          return (
            <div
              key={item.id}
              className="absolute top-1/2 left-1/2 aspect-[4/3] w-[min(44cqw,82cqh)] transition-transform duration-1000 ease-glide [transform:translate(calc(-50%+var(--x)),-46%)_translateZ(var(--z))_rotateY(var(--turn))] group-hover:[transform:translate(calc(-50%+var(--x)*1.1),-50%)_translateZ(calc(var(--z)+1.5rem))_rotateY(calc(var(--turn)*.6))] portrait:w-[min(36cqw,74cqh)]"
              style={{ '--x': `${place * 50}%`, '--turn': `${place * -24}deg`, '--z': `${-Math.abs(place) * 10}rem`, zIndex: 5 - Math.abs(place) } as React.CSSProperties}
            >
              <Artwork item={item} className="h-full w-full rounded-[1.3rem] shadow-[0_2rem_3.5rem_-1.2rem_rgb(38_56_110/.45)] ring-1 ring-white" />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Portal({ section, title, text, items, Icon, delay }: { section: Section; title: string; text: string; items: Item[]; Icon: typeof AppWindow; delay: number }) {
  const { send } = useStage();
  return (
    <motion.button
      type="button"
      onClick={() => send({ type: 'view', view: section })}
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1, delay, ease: glide }}
      className={`group glass prism-edge tint-${section} relative min-h-0 flex-1 overflow-hidden rounded-[2rem] text-left hover:[--edge:1] portrait:h-[17rem] portrait:flex-none portrait:rounded-[1.6rem]`}
    >
      <div
        className="absolute inset-0 opacity-60 transition-opacity duration-700 group-hover:opacity-100"
        style={{ background: 'radial-gradient(70% 55% at 50% 0%, color-mix(in srgb, var(--from) 26%, transparent), transparent)' }}
      />
      <Fan items={items} />
      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-surface via-surface/85 to-transparent px-9 pt-28 pb-8 portrait:px-7 portrait:pt-16 portrait:pb-6">
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <h2 className="flex items-center gap-4 font-display text-[2rem] leading-tight font-light portrait:gap-3 portrait:text-[1.65rem]">
              <Icon className="size-8 shrink-0 portrait:size-6" strokeWidth={1.4} style={{ color: 'var(--from)' }} />
              {title}
            </h2>
            <p className="mt-3 text-[1.1rem] leading-relaxed text-muted portrait:mt-1.5 portrait:text-[0.98rem]">
              {text} <span className="whitespace-nowrap text-ink">{count(items.length, section === 'videos' ? 'video' : 'project')}</span>
            </p>
          </div>
          <span className="grid size-14 shrink-0 place-items-center rounded-full border border-ink/20 transition duration-500 ease-glide group-hover:translate-x-1 group-hover:bg-ink group-hover:text-canvas portrait:size-11">
            <ArrowRight className="size-6 portrait:size-5" strokeWidth={1.6} />
          </span>
        </div>
      </div>
    </motion.button>
  );
}

function Home() {
  const { catalog } = useStage();
  return (
    <div className="flex h-full flex-col px-14 pt-6 pb-14 portrait:px-10 portrait:pt-6 portrait:pb-10">
      <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: glide }} className="max-w-[50rem] font-display text-[2.4rem] leading-[1.16] font-light tracking-tight portrait:text-[2.05rem]">
        Interactive Demo Stage
      </motion.h1>
      <div className="mt-8 flex min-h-0 flex-1 gap-7 portrait:mt-6 portrait:flex-col portrait:gap-6">
        <Portal section="apps" title="Applications" text="Open our products live." items={catalog.apps} Icon={AppWindow} delay={0.1} />
        <Portal section="videos" title="Videos" text="Watch our work in action." items={catalog.videos} Icon={Clapperboard} delay={0.2} />
      </div>
    </div>
  );
}

function Header({ brand }: { brand: BrandInfo }) {
  const { stage, presence, connected, send } = useStage();
  return (
    <header className="flex h-24 shrink-0 items-center justify-between px-14 portrait:px-10">
      {stage.view === 'home' ? (
        <Brand brand={brand} className="text-[1.15rem]" />
      ) : (
        <button type="button" onClick={() => send({ type: 'view', view: 'home' })} className="-ml-4 flex h-12 items-center gap-2 rounded-full px-4 text-[1.1rem] text-muted transition-colors hover:text-ink">
          <ChevronLeft className="size-5" /> Home
        </button>
      )}
      <div className="flex items-center gap-2">
        {!connected ? (
          <span className="flex h-11 items-center gap-2.5 px-4 text-amber" role="status">
            <WifiOff className="size-4" /> Reconnecting
          </span>
        ) : (
          <button
            type="button"
            onClick={() => send({ type: 'pairing', visible: true })}
            className="flex h-11 items-center gap-2.5 rounded-full border border-ink/10 px-5 text-muted transition-colors hover:text-ink"
          >
            <Smartphone className="size-4" />
            {presence.remotes ? count(presence.remotes, 'phone') + ' connected' : 'Connect a phone'}
            {presence.remotes > 0 && <span className="size-2 rounded-full bg-mint shadow-[0_0_.6rem_var(--color-mint)]" />}
          </button>
        )}
        <button type="button" onClick={() => send({ type: 'lock' })} aria-label="Lock the Holobox" className="grid size-11 place-items-center rounded-full border border-ink/10 text-muted transition-colors hover:text-ink">
          <Lock className="size-4" />
        </button>
      </div>
    </header>
  );
}

export function HoloboxPage({ brand }: { brand: BrandInfo; onSignedOut: () => void }) {
  const { stage, catalog, pairing, send, notice } = useStage();
  const { view } = stage;
  const video = view === 'player' ? catalog.videos.find((item) => item.id === stage.videoId) : undefined;
  const app = view === 'app' ? catalog.apps.find((item) => item.id === stage.appId) : undefined;
  const covered = Boolean(video || app);
  useThumbnailCapture(catalog.videos, !covered);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'Escape') {
        if (stage.pairingVisible) send({ type: 'pairing', visible: false });
        else if (view === 'player') send({ type: 'video.stop' });
        else if (view !== 'home') send({ type: 'view', view: view === 'app' ? 'apps' : 'home' });
      } else if (event.key === ' ' && view === 'player') {
        event.preventDefault();
        send({ type: stage.playback.paused || stage.playback.ended ? 'video.resume' : 'video.pause' });
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [view, stage.pairingVisible, stage.playback.paused, stage.playback.ended, send]);

  const showPairing = stage.pairingVisible && pairing;
  const scene = video ? 'player' : app ? 'app' : view === 'videos' || view === 'apps' ? view : 'home';

  return (
    <main className="relative h-dvh overflow-hidden">
      <Ambient energy={scene === 'home' ? 0.8 : 0.42} shift={scene === 'videos' ? -0.35 : scene === 'apps' ? 0.35 : 0} paused={covered} />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={scene}
          initial={{ opacity: 0, scale: covered ? 1.05 : 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: covered ? 0.985 : 1.03 }}
          transition={{ duration: 0.6, ease: glide }}
          className="absolute inset-0"
        >
          {scene === 'player' && video ? (
            <VideoStage video={video} />
          ) : scene === 'app' && app ? (
            <AppStage app={app} />
          ) : (
            <div className="flex h-full flex-col">
              <Header brand={brand} />
              <div className="min-h-0 flex-1">{scene === 'home' ? <Home /> : <Gallery section={scene as Section} />}</div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {showPairing && (
          <motion.div
            key="pairing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => send({ type: 'pairing', visible: false })}
            className="fixed inset-0 z-20 grid place-items-center bg-canvas/75 p-10 backdrop-blur-md"
          >
            <motion.div initial={{ scale: 0.94, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.5, ease: glide }}>
              <PairingCard pairing={pairing} className="flex max-w-[44rem] items-center gap-9 p-9 portrait:max-w-[26rem] portrait:flex-col portrait:gap-6 portrait:p-7 portrait:text-center" />
            </motion.div>
          </motion.div>
        )}
        {notice && (
          <motion.p key="notice" role="alert" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass fixed bottom-10 left-1/2 z-30 -translate-x-1/2 rounded-full px-7 py-4">
            {notice}
          </motion.p>
        )}
      </AnimatePresence>
    </main>
  );
}
