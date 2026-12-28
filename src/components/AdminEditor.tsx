import { ImagePlus, LoaderCircle, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { admin, type LinkCheck } from '../services/api';
import { toThumbnail } from '../services/picture';
import type { AppItem, Catalog, Item, VideoItem } from '../services/types';
import { Artwork } from './Artwork';

export type Editing = { section: 'videos'; item: VideoItem } | { section: 'apps'; item: AppItem | null };

/** A modal from the browser itself, which handles focus, Escape and the page behind it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[94dvh] w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto rounded-3xl border border-ink/10 bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/35"
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-xl leading-snug font-light">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const field = 'mt-1.5 w-full rounded-xl border border-ink/20 bg-white px-3.5 text-base font-normal outline-none placeholder:text-muted/70 focus:border-ice';

function LinkResult({ check }: { check: LinkCheck | 'busy' | null }) {
  if (!check) return null;
  if (check === 'busy') return <p className="mt-2 text-sm text-muted">Checking the link…</p>;
  if (!check.reachable) return <p className="mt-2 text-sm text-amber">This address did not answer. You can still save it.</p>;
  return <p className="mt-2 text-sm text-mint">{check.embeddable ? 'The link works and opens inside the Holobox screen.' : 'The link works. This website opens in its own full-screen tab.'}</p>;
}

interface Props {
  editing: Editing;
  categories: string[];
  onSaved: (content: Catalog, message: string) => void;
  onClose: () => void;
}

export function AdminEditor({ editing, categories, onSaved, onClose }: Props) {
  const { section, item } = editing;
  const project = section === 'apps';
  const [name, setName] = useState(item?.name ?? '');
  const [url, setUrl] = useState(project ? (item?.url ?? '') : '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [category, setCategory] = useState(item?.category ?? '');
  const [openMode, setOpenMode] = useState<AppItem['openMode']>(project ? (item?.openMode ?? 'auto') : 'auto');
  const [picture, setPicture] = useState<{ blob: Blob; preview: string } | 'removed' | null>(null);
  const [check, setCheck] = useState<LinkCheck | 'busy' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checked = useRef('');

  useEffect(() => () => void (picture && picture !== 'removed' && URL.revokeObjectURL(picture.preview)), [picture]);

  const shown: Item = {
    id: '', name: name || 'New project', description: '', category: '',
    thumbnail: picture === 'removed' ? '' : (picture?.preview ?? item?.thumbnail ?? ''),
  };

  async function choosePicture(file?: File) {
    if (!file) return;
    setError('');
    try {
      const blob = await toThumbnail(file);
      setPicture({ blob, preview: URL.createObjectURL(blob) });
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  async function checkUrl() {
    let address = url.trim();
    // People often paste an address without its beginning.
    if (address && !/^([a-z][a-z\d+.-]*:|\/)/i.test(address)) {
      address = `https://${address}`;
      setUrl(address);
    }
    if (!/^https?:\/\//i.test(address) || checked.current === address) return;
    checked.current = address;
    setCheck('busy');
    const result = await admin.checkLink(address).catch(() => null);
    if (checked.current === address) setCheck(result);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const thumbnail = picture === 'removed' ? '' : picture ? await admin.addPicture(picture.blob) : undefined;
      const details = { name, description, category, thumbnail };
      const address = url.trim();
      const link = /^([a-z][a-z\d+.-]*:|\/)/i.test(address) ? address : `https://${address}`;
      const content = editing.section === 'apps' ? await admin.saveProject(editing.item?.id ?? null, { ...details, url: link, openMode }) : await admin.saveVideo(editing.item.id, details);
      onSaved(content, item ? 'Changes saved' : 'Project added');
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={item ? `Edit ${item.name}` : 'Add a project link'} onClose={onClose}>
      <form onSubmit={save} className="mt-6 space-y-5 text-sm font-medium">
        <div className="flex items-center gap-4">
          <Artwork key={shown.thumbnail} item={shown} className="aspect-[16/10] w-28 shrink-0 sm:w-36 rounded-2xl ring-1 ring-ink/10" />
          <div className="flex min-w-0 flex-wrap gap-2">
            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-ink/20 px-4 whitespace-nowrap hover:bg-sunken focus-within:outline-2 focus-within:outline-ice">
              <ImagePlus className="size-4.5" /> Choose picture
              <input type="file" accept="image/*" className="sr-only" onChange={(event) => choosePicture(event.target.files?.[0])} />
            </label>
            {shown.thumbnail && !shown.thumbnail.startsWith('/captured/') && (
              <button type="button" onClick={() => setPicture('removed')} className="flex h-11 items-center gap-2 rounded-xl px-3 text-muted hover:bg-sunken">
                <Trash2 className="size-4.5" /> Remove picture
              </button>
            )}
          </div>
        </div>
        <label className="block">
          Name
          <input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={`${field} h-12`} />
        </label>
        {project && (
          <div>
            <label className="block">
              Link
              <input required inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://project.example.com" value={url} onChange={(event) => { setUrl(event.target.value); setCheck(null); checked.current = ''; }} onBlur={checkUrl} className={`${field} h-12`} />
            </label>
            <div role="status"><LinkResult check={check} /></div>
          </div>
        )}
        <label className="block">
          Description <span className="font-normal text-muted">(optional)</span>
          <textarea rows={2} maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} className={`${field} resize-y py-2.5 leading-normal`} />
        </label>
        <div className={project ? 'grid gap-5 sm:grid-cols-2' : ''}>
          <label className="block">
            Category <span className="font-normal text-muted">(optional)</span>
            <input list="categories" maxLength={60} value={category} onChange={(event) => setCategory(event.target.value)} className={`${field} h-12`} />
            <datalist id="categories">{categories.map((entry) => <option key={entry} value={entry} />)}</datalist>
          </label>
          {project && (
            <label className="block">
              How it opens
              <select value={openMode} onChange={(event) => setOpenMode(event.target.value as AppItem['openMode'])} className={`${field} h-12`}>
                <option value="auto">Automatic</option>
                <option value="embed">Inside the Holobox screen</option>
                <option value="window">In its own tab</option>
              </select>
            </label>
          )}
        </div>
        <p role="alert" className="text-danger empty:hidden">{error}</p>
        <div className="flex justify-end gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="h-12 rounded-xl px-5 hover:bg-sunken">Cancel</button>
          <button type="submit" disabled={busy} className="flex h-12 items-center gap-2 rounded-xl bg-ink px-6 text-canvas transition-opacity hover:opacity-85 disabled:opacity-50">
            {busy && <LoaderCircle className="size-4 animate-spin" />} {item ? 'Save changes' : 'Add project'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
