import { ArrowUpRight, Play, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSection, useStage } from '../context/StageContext';
import type { Section } from '../services/types';
import { Artwork } from './Artwork';

export function RemoteList({ section }: { section: Section }) {
  const { send, socket } = useStage();
  const { all, items, categories, category, query } = useSection(section);
  const videos = section === 'videos';
  const [opening, setOpening] = useState('');
  const lastScroll = useRef(0);
  const trailing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => () => clearTimeout(trailing.current), []);
  useEffect(() => {
    list.current?.scrollTo({ top: 0 });
  }, [category, query]);

  const follow = () => {
    const share = () => {
      const element = list.current;
      if (!element || !socket.connected) return;
      lastScroll.current = Date.now();
      const room = element.scrollHeight - element.clientHeight;
      socket.emit('scroll', { section, ratio: room > 0 ? element.scrollTop / room : 0 });
    };
    clearTimeout(trailing.current);
    if (Date.now() - lastScroll.current > 120) share();
    else trailing.current = setTimeout(share, 120);
  };

  const open = async (id: string) => {
    navigator.vibrate?.(10);
    setOpening(id);
    await send({ type: videos ? 'video.open' : 'app.open', id });
    setOpening('');
  };

  if (!all.length) {
    return (
      <p className="grid flex-1 place-items-center px-10 text-center leading-relaxed text-muted">
        {videos ? 'No videos yet. Add files to the public/videos folder.' : 'No applications yet. Add them to public/links/projects.json.'}
      </p>
    );
  }

  return (
    <>
      <ul ref={list} onScroll={follow} className="no-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pt-1 pb-6">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => open(item.id)}
              aria-label={`${videos ? 'Play' : 'Open'} ${item.name} on the Holobox`}
              className={`glass tint-${section} flex w-full items-center gap-4 rounded-3xl p-2.5 text-left transition-transform duration-200 active:scale-[.98] ${opening === item.id ? 'border-ink/40' : ''}`}
            >
              <Artwork item={item} className="aspect-[4/3] w-28 shrink-0 rounded-2xl" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[1.05rem] leading-snug font-medium">{item.name}</span>
                {(item.category || item.description) && <span className="mt-1 block truncate text-sm text-muted">{item.category || item.description}</span>}
              </span>
              <span className="mr-1.5 grid size-11 shrink-0 place-items-center rounded-full bg-ink/8" style={{ color: 'var(--from)' }}>
                {videos ? <Play className="ml-0.5 size-4.5 fill-current" strokeWidth={0} /> : <ArrowUpRight className="size-5" />}
              </span>
            </button>
          </li>
        ))}
        {!items.length && <li className="py-16 text-center text-muted">Nothing matches this search.</li>}
      </ul>

      {/* Search sits at the bottom, where the thumb already is. */}
      <div className="space-y-3 border-t border-ink/8 px-4 pt-3 pb-3">
        {categories.length > 1 && (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Category">
            {['', ...categories].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => send({ type: 'filter', section, category: name })}
                className="h-11 shrink-0 rounded-full border border-ink/10 px-4.5 text-sm text-muted aria-pressed:border-transparent aria-pressed:bg-ink aria-pressed:text-canvas"
              >
                {name || 'All'}
              </button>
            ))}
          </div>
        )}
        <SearchField section={section} query={query} />
      </div>
    </>
  );
}

/** Types at once on the phone and shares the text a moment later, so slow Wi-Fi never eats letters. */
function SearchField({ section, query }: { section: Section; query: string }) {
  const { send } = useStage();
  const [text, setText] = useState(query);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(query);
  }, [query]);
  useEffect(() => {
    if (text === query) return;
    const timer = setTimeout(() => focused.current && send({ type: 'filter', section, query: text }), 180);
    return () => clearTimeout(timer);
  }, [text, query, section, send]);
  return (
    <label className="flex h-12 items-center gap-3 rounded-2xl bg-ink/6 px-4 text-muted">
      <Search className="size-4.5 shrink-0" />
      <input
        value={text}
        onFocus={() => (focused.current = true)}
        onBlur={() => (focused.current = false)}
        onChange={(event) => setText(event.target.value)}
        placeholder={section === 'videos' ? 'Search videos' : 'Search applications'}
        aria-label="Search"
        enterKeyHint="search"
        className="h-full min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
      />
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          className="-mr-2 grid size-10 place-items-center"
          onClick={() => {
            setText('');
            send({ type: 'filter', section, query: '' });
          }}
        >
          <X className="size-4.5" />
        </button>
      )}
    </label>
  );
}
