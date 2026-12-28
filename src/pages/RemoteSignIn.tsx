import { LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Brand } from '../components/Brand';
import { signIn } from '../services/api';
import type { Brand as BrandInfo } from '../services/types';

export function RemoteSignIn({ brand, onSignedIn }: { brand: BrandInfo; onSignedIn: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value || busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn(value, 'remote');
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setValue('');
      setBusy(false);
    }
  }

  return (
    <main className="flex h-dvh flex-col bg-[radial-gradient(120%_50%_at_50%_0%,rgb(143_208_255/.45),transparent),radial-gradient(90%_40%_at_10%_10%,rgb(247_163_196/.35),transparent)] px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <Brand brand={brand} />
      <div className="flex min-h-0 flex-1 flex-col justify-end">
        <h1 className="font-display text-[1.9rem] leading-tight font-extralight">Connect to the Holobox</h1>
        <p className="mt-3 leading-relaxed text-muted">Enter the access password to connect your phone.</p>
        <form onSubmit={submit} className="mt-7">
          <input
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="Password"
            aria-label="Password"
            aria-describedby="pair-error"
            className="glass h-16 w-full rounded-2xl px-6 text-lg outline-none placeholder:text-ink/30 focus:border-ink/40"
          />
          <p id="pair-error" role="alert" className="min-h-12 py-3 text-sm leading-snug text-danger">{error}</p>
          <button type="submit" disabled={!value || busy} className="flex h-15 w-full items-center justify-center gap-3 rounded-2xl bg-ink text-lg font-medium text-canvas transition active:scale-[.98] disabled:opacity-40">
            {busy ? <><LoaderCircle className="size-5 animate-spin" /> Connecting</> : 'Connect'}
          </button>
        </form>
      </div>
    </main>
  );
}
