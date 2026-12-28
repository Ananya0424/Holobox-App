import { ArrowUpRight, Play, Search, SearchX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { useSection, useStage } from '../context/StageContext';
import type { Item, Section } from '../services/types';
import { Artwork } from './Artwork';

const COPY = {
  videos: { title: 'Videos', empty: 'Add video files to the public/videos folder and they appear here.', action: 'Play video', Icon: Play },
  apps: { title: 'Applications', empty: 'Add projects to public/links/projects.json and they appear here.', action: 'Open project', Icon: ArrowUpRight },
};

function Card({ item, section, index, onOpen }: { item: Item; section: Section; index: number; onOpen: () => void }) {
  const { action, Icon } = COPY[section];
  return (
    <motion.button
      type="button"
      layout="position"
      initial={{ opacity: 0, y: 36 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.65, delay: Math.min(index, 8) * 0.05, ease: [0.22, 1, 0.36, 1] }}
      onClick={onOpen}
      aria-label={`${action}: ${item.name}`}
      className={`group glass prism-edge tint-${section} flex flex-col overflow-hidden rounded-[1.6rem] text-left [--edge:.35] hover:[--edge:1]`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden portrait:aspect-[4/4.2]">
        <Artwork item={item} className="h-full w-full transition-transform duration-700 ease-glide group-hover:scale-[1.05]" />
        <span className="absolute right-4 bottom-4 grid size-14 place-items-center rounded-full border border-white/60 bg-white/85 text-ink shadow-lg transition duration-500 ease-glide group-hover:scale-110 group-hover:bg-ink group-hover:text-canvas">
          <Icon className={`size-6 ${section === 'videos' ? 'ml-0.5 fill-current' : ''}`} strokeWidth={section === 'videos' ? 0 : 1.75} />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-6 py-5">
        <h2 className="truncate font-display text-[1.15rem] font-normal">{item.name}</h2>
        <p className="line-clamp-2 min-h-[1.5em] leading-normal text-muted">{item.description || item.category || action}</p>
      </div>
    </motion.button>
  );
}

export function Gallery({ section }: { section: Section }) {
  const { send, socket, stage } = useStage();
  const { all, items, categories, category, query } = useSection(section);
  const { title, empty } = COPY[section];
  const scroller = useRef<HTMLDivElement>(null);
  const initialScroll = useRef(stage.scroll[section]);

  // The phone moves through its list and this gallery glides along.
  useEffect(() => {
    const move = (ratio: number, behavior: ScrollBehavior) => {
      const element = scroller.current;
      if (element) element.scrollTo({ top: ratio * (element.scrollHeight - element.clientHeight), behavior });
    };
    move(initialScroll.current, 'auto');
    const follow = (input: { section: Section; ratio: number }) => input.section === section && move(input.ratio, 'smooth');
    socket.on('scroll', follow);
    return () => void socket.off('scroll', follow);
  }, [socket, section]);
  useEffect(() => {
    // In braces: newer browsers return a promise from scrollTo, which React would take for a cleanup.
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [category, query]);

  const filter = (change: { category?: string; query?: string }) => send({ type: 'filter', section, ...change });

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-14 pt-4 pb-7 portrait:px-10">
        <h1 className="font-display text-[3.1rem] leading-none font-extralight tracking-tight">{title}</h1>
        {all.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {categories.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
                {['', ...categories].map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={category === name}
                    onClick={() => filter({ category: name })}
                    className="relative h-11 rounded-full border border-ink/10 px-5 text-muted transition-colors hover:text-ink aria-pressed:border-transparent aria-pressed:text-canvas"
                  >
                    {category === name && <motion.span layoutId={`category-${section}`} className="absolute inset-0 rounded-full bg-ink" />}
                    <span className="relative">{name || 'All'}</span>
                  </button>
                ))}
              </div>
            )}
            <label className="flex h-11 w-60 items-center gap-3 rounded-full border border-ink/10 bg-surface/80 px-4 text-muted focus-within:border-ink/30">
              <Search className="size-4 shrink-0" />
              <input
                value={query}
                onChange={(event) => filter({ query: event.target.value })}
                placeholder="Search"
                aria-label={`Search ${title.toLowerCase()}`}
                className="w-full min-w-0 bg-transparent text-ink outline-none placeholder:text-muted"
              />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => filter({ query: '' })}>
                  <X className="size-4" />
                </button>
              )}
            </label>
          </div>
        )}
      </header>

      <div ref={scroller} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-14 pt-1 pb-16 [mask-image:linear-gradient(transparent,#000_1rem,#000_calc(100%-5rem),transparent)] portrait:px-10">
        {items.length ? (
          <div className="grid grid-cols-3 gap-7 portrait:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {items.map((item, index) => (
                <Card key={item.id} item={item} section={section} index={index} onOpen={() => send({ type: section === 'videos' ? 'video.open' : 'app.open', id: item.id })} />
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="grid h-full place-content-center justify-items-center gap-4 pb-24 text-center text-muted">
            <SearchX className="size-10" strokeWidth={1.25} />
            <p className="max-w-md text-[1.15rem] leading-relaxed">{all.length ? 'Nothing matches this search.' : empty}</p>
          </div>
        )}
      </div>
    </div>
  );
}
