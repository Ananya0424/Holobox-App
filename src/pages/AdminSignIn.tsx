import { useState, type FormEvent } from 'react';
import { Brand } from '../components/Brand';
import { signIn } from '../services/api';
import type { Brand as BrandInfo } from '../services/types';

export function AdminSignIn({ brand, onSignedIn }: { brand: BrandInfo; onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(password, 'admin');
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setPassword('');
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(90%_60%_at_80%_0%,rgb(143_208_255/.4),transparent),radial-gradient(70%_50%_at_10%_10%,rgb(247_163_196/.3),transparent)] p-5">
      <form onSubmit={submit} className="glass w-full max-w-md rounded-[1.75rem] p-8">
        <Brand brand={brand} />
        <h1 className="mt-10 font-display text-2xl leading-snug font-light">Manage videos and links</h1>
        <label className="mt-7 block text-sm font-medium">
          Password
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby="admin-error"
            className="mt-2 h-13 w-full rounded-xl border border-ink/20 bg-white px-4 text-lg outline-none focus:border-ice"
          />
        </label>
        <p id="admin-error" role="alert" className="min-h-10 pt-2.5 text-sm text-danger">{error}</p>
        <button type="submit" disabled={!password || busy} className="h-13 w-full rounded-xl bg-ink font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-40">
          Sign in
        </button>
      </form>
    </main>
  );
}
