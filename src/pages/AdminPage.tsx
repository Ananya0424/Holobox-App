import { AppWindow, Clapperboard, ExternalLink, LogOut, Pencil, Plus, Search, Trash2, TriangleAlert, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { AdminEditor, Dialog, type Editing } from '../components/AdminEditor';
import { Artwork } from '../components/Artwork';
import { Brand } from '../components/Brand';
import { admin, ApiError, signOut } from '../services/api';
import { fileSize } from '../services/format';
import type { AppItem, Brand as BrandInfo, Catalog, Section, VideoItem } from '../services/types';

interface UploadJob {
  id: number;
  file: File;
  progress: number;
  error: string;
  controller: AbortController;
}
let nextJob = 1;

/** Sends the chosen files one after another, so each gets the full speed of the Wi-Fi. */
function useUploads(onContent: (content: Catalog) => void) {
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const running = useRef(false);
  const queue = useRef<UploadJob[]>([]);

  const update = (id: number, change: Partial<UploadJob>) => setJobs((all) => all.map((job) => (job.id === id ? { ...job, ...change } : job)));
  const drop = (id: number) => setJobs((all) => all.filter((job) => job.id !== id));

  const add = async (files: File[]) => {
    const added = files.map((file): UploadJob => ({ id: nextJob++, file, progress: 0, error: '', controller: new AbortController() }));
    setJobs((all) => [...all, ...added]);
    queue.current.push(...added);
    if (running.current) return;
    running.current = true;
    for (let job = queue.current.shift(); job; job = queue.current.shift()) {
      const { id, file, controller } = job;
      if (controller.signal.aborted) continue;
      try {
        onContent(await admin.uploadVideo(file, (progress) => update(id, { progress }), controller.signal));
        drop(id);
      } catch (problem) {
        if (!controller.signal.aborted) update(id, { error: (problem as Error).message });
      }
    }
    running.current = false;
  };
  const cancel = (job: UploadJob) => {
    job.controller.abort();
    drop(job.id);
  };
  const busy = jobs.some((job) => !job.error);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  return { jobs, add, cancel };
}

export function AdminPage({ brand, onSignedOut }: { brand: BrandInfo; onSignedOut: () => void }) {
  const [content, setContent] = useState<Catalog | null>(null);
  const [section, setSection] = useState<Section>('videos');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<{ section: Section; item: VideoItem | AppItem } | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const uploads = useUploads((next) => {
    setContent(next);
    setMessage({ text: 'Video added' });
  });
  const signedOut = useRef(onSignedOut);
  signedOut.current = onSignedOut;

  const refresh = useCallback(async () => {
    try {
      setContent(await admin.load());
    } catch (problem) {
      if ((problem as ApiError).status === 401) signedOut.current();
    }
  }, []);
  // Also picks up files added by hand and the pictures the Holobox takes from new videos.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => document.visibilityState === 'visible' && refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  const chooseFiles = (list: FileList | null) => {
    const files = [...(list ?? [])];
    const videos = files.filter((file) => /\.(mp4|webm|m4v|mov|ogv)$/i.test(file.name));
    if (videos.length < files.length) setMessage({ text: 'Only video files can be added here: MP4, WebM, M4V, MOV or OGV.', bad: true });
    if (videos.length) void uploads.add(videos);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!event.dataTransfer.files.length) return;
    setSection('videos');
    chooseFiles(event.dataTransfer.files);
  };

  async function remove() {
    if (!deleting) return;
    const { item } = deleting;
    try {
      setContent(await admin.remove(deleting.section, item.id));
      setMessage({ text: `${item.name} was deleted` });
    } catch (problem) {
      setMessage({ text: (problem as Error).message, bad: true });
    }
    setDeleting(null);
  }

  const wanted = query.trim().toLowerCase();
  const matches = <T extends VideoItem | AppItem>(items: T[]) => items.filter((item) => `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(wanted));
  const videos = matches(content?.videos ?? []);
  const apps = matches(content?.apps ?? []);
  const shown = section === 'videos' ? videos : apps;
  const categories = [...new Set((content?.[section] ?? []).map((item) => item.category).filter(Boolean))].sort();

  const row = (item: VideoItem | AppItem, detail: React.ReactNode, edit: () => void) => (
    <li key={item.id} className="flex items-center gap-4 py-3.5 sm:gap-5">
      <Artwork item={item} className="aspect-[16/10] w-24 shrink-0 rounded-xl ring-1 ring-ink/10 sm:w-32" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-medium">{item.name}</h2>
        <div className="mt-0.5 truncate text-sm text-muted">{detail}</div>
        {item.category && <span className="mt-1.5 inline-block rounded-full bg-sunken px-2.5 py-0.5 text-xs text-muted">{item.category}</span>}
      </div>
      <div className="flex shrink-0 max-sm:flex-col">
        <button type="button" aria-label={`Edit ${item.name}`} onClick={edit} className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-sunken">
          <Pencil className="size-4.5" /> <span className="max-sm:hidden">Edit</span>
        </button>
        <button type="button" aria-label={`Delete ${item.name}`} onClick={() => setDeleting({ section, item })} className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-danger hover:bg-danger/8">
          <Trash2 className="size-4.5" /> <span className="max-sm:hidden">Delete</span>
        </button>
      </div>
    </li>
  );

  return (
    <div
      className="min-h-dvh bg-[radial-gradient(70rem_26rem_at_85%_0%,rgb(143_208_255/.35),transparent),radial-gradient(50rem_22rem_at_10%_0%,rgb(247_163_196/.25),transparent)]"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDragging(false)}
      onDrop={drop}
    >
      <div className="mx-auto max-w-5xl px-4 pb-24 sm:px-8">
        <header className="flex h-20 items-center justify-between">
          <Brand brand={brand} />
          <button type="button" onClick={() => signOut().then(onSignedOut, onSignedOut)} className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-muted hover:bg-ink/5">
            <LogOut className="size-4.5" /> Sign out
          </button>
        </header>

        <div className="flex flex-wrap items-end justify-between gap-5 pt-6 pb-8">
          <div>
            <h1 className="font-display text-3xl leading-tight font-extralight sm:text-4xl">Manage your content</h1>
            <p className="mt-3 text-muted">Changes appear on the Holobox and the phone right away.</p>
          </div>
          {section === 'videos' ? (
            <label className="flex h-12 cursor-pointer items-center gap-2.5 rounded-xl bg-ink px-5 font-medium text-canvas transition-opacity focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ice hover:opacity-85">
              <Upload className="size-5" /> Add videos
              <input type="file" multiple accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.m4v,.mov,.ogv" className="sr-only" onChange={(event) => { chooseFiles(event.target.files); event.target.value = ''; }} />
            </label>
          ) : (
            <button type="button" onClick={() => setEditing({ section: 'apps', item: null })} className="flex h-12 items-center gap-2.5 rounded-xl bg-ink px-5 font-medium text-canvas transition-opacity hover:opacity-85">
              <Plus className="size-5" /> Add project link
            </button>
          )}
        </div>

        {Boolean(content?.issues.length) && (
          <div role="alert" className="mb-5 flex gap-3 rounded-2xl border border-amber/25 bg-[#fff6e3] p-4 text-sm leading-relaxed text-amber">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-medium">Some content could not be loaded</p>
              {content!.issues.map((issue) => <p key={issue} className="break-words">{issue}</p>)}
            </div>
          </div>
        )}

        <main className="rounded-3xl border border-ink/8 bg-white/90 px-4 pb-3 shadow-[0_1.5rem_4rem_-2rem_rgb(38_56_110/.35)] sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-ink/8 pt-3 pb-3">
            <div role="tablist" aria-label="Content" className="flex gap-1">
              {([['videos', 'Videos', Clapperboard], ['apps', 'Project links', AppWindow]] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={section === key}
                  onClick={() => setSection(key)}
                  className="flex h-11 items-center gap-2 rounded-xl px-3.5 text-muted aria-selected:bg-sunken aria-selected:font-medium aria-selected:text-ink"
                >
                  <Icon className="size-4.5" /> {label} <span className="text-sm tabular-nums">{content?.[key].length ?? ''}</span>
                </button>
              ))}
            </div>
            <label className="flex h-11 w-full items-center gap-2.5 rounded-xl bg-sunken px-3.5 text-muted focus-within:outline-2 focus-within:outline-ice sm:w-60">
              <Search className="size-4.5 shrink-0" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search content" className="w-full min-w-0 bg-transparent text-ink outline-none placeholder:text-muted" />
            </label>
          </div>

          {section === 'videos' && uploads.jobs.length > 0 && (
            <ul className="space-y-4 border-b border-ink/8 py-5" aria-label="Uploads">
              {uploads.jobs.map((job) => (
                <li key={job.id} className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex justify-between gap-4 text-sm">
                      <span className="truncate font-medium">{job.file.name}</span>
                      <span className={`shrink-0 tabular-nums ${job.error ? 'text-danger' : 'text-muted'}`}>{job.error || (job.progress ? `${Math.round(job.progress * 100)}% of ${fileSize(job.file.size)}` : 'Waiting')}</span>
                    </p>
                    <progress aria-label={`Uploading ${job.file.name}`} max={1} value={job.error ? 0 : job.progress} className="mt-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-sunken [&::-moz-progress-bar]:bg-ice [&::-webkit-progress-bar]:bg-sunken [&::-webkit-progress-value]:bg-ice" />
                  </div>
                  <button type="button" aria-label={`${job.error ? 'Dismiss' : 'Cancel'} ${job.file.name}`} onClick={() => uploads.cancel(job)} className="grid size-11 place-items-center rounded-xl text-muted hover:bg-sunken">
                    <X className="size-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!content ? (
            <p role="status" className="py-20 text-center text-muted">Loading…</p>
          ) : shown.length ? (
            <ul className="divide-y divide-ink/8">
              {section === 'videos'
                ? videos.map((video) => row(video, `${fileSize(video.size)}${video.description ? `, ${video.description}` : ''}`, () => setEditing({ section: 'videos', item: video })))
                : apps.map((app) =>
                    row(
                      app,
                      <a href={app.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 hover:text-ice hover:underline">
                        <span className="truncate">{app.url.replace(/^https?:\/\//, '')}</span> <ExternalLink className="size-3.5 shrink-0" />
                      </a>,
                      () => setEditing({ section: 'apps', item: app }),
                    ),
                  )}
            </ul>
          ) : (
            <p className="px-6 py-20 text-center leading-relaxed text-muted">
              {wanted ? 'Nothing matches this search.' : section === 'videos' ? 'No videos yet. Add some, or drop files anywhere on this page.' : 'No project links yet. Add your first one.'}
            </p>
          )}
        </main>
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-ice bg-white/85">
          <p className="flex items-center gap-3 font-display text-xl font-light"><Upload className="size-6 text-ice" /> Drop videos to add them</p>
        </div>
      )}
      {editing && (
        <AdminEditor
          editing={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(next, text) => {
            setContent(next);
            setEditing(null);
            setMessage({ text });
          }}
        />
      )}
      {deleting && (
        <Dialog title={`Delete ${deleting.item.name}?`} onClose={() => setDeleting(null)}>
          <p className="mt-4 leading-relaxed text-muted">
            {deleting.section === 'videos'
              ? `This deletes the file ${(deleting.item as VideoItem).file} from the Holobox computer. It cannot be undone, so keep a copy if you still need it.`
              : 'This removes the link from the Holobox and the phone. The project website itself is not changed.'}
          </p>
          <div className="mt-7 flex justify-end gap-2.5 text-sm font-medium">
            <button type="button" autoFocus onClick={() => setDeleting(null)} className="h-12 rounded-xl px-5 hover:bg-sunken">Cancel</button>
            <button type="button" onClick={remove} className="h-12 rounded-xl bg-danger px-6 text-white transition-opacity hover:opacity-85">
              {deleting.section === 'videos' ? 'Delete video' : 'Delete link'}
            </button>
          </div>
        </Dialog>
      )}
      {message && (
        <p role={message.bad ? 'alert' : 'status'} className={`fixed bottom-6 left-1/2 z-20 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl px-6 py-4 text-sm font-medium text-white shadow-2xl ${message.bad ? 'bg-danger' : 'bg-ink'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
