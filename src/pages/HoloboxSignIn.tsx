import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Ambient } from '../components/Ambient';
import { signIn, tryDisplayUnlock } from '../services/api';
import type { Brand } from '../services/types';

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 1, delay, ease: [0.22, 1, 0.36, 1] as const },
});

export function HoloboxSignIn({ brand, onSignedIn }: { brand: Brand; onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stopped = false;
    const check = () =>
      tryDisplayUnlock().then(
        (res) => {
          if (!stopped && res.unlocked) onSignedIn();
        },
        () => {},
      );
    void check();
    const timer = setInterval(check, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [onSignedIn]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    // Only allowed straight after a touch or key press, so ask now and not after the reply.
    document.documentElement.requestFullscreen?.().catch(() => {});
    try {
      await signIn(password, 'display');
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <main className="grid h-dvh place-items-center px-8">
      <Ambient energy={1.15} />
      <div className="-mt-[6vh] portrait:-mt-[16vh] flex w-full max-w-[46rem] flex-col items-center text-center">
        {brand.logo && (
          <motion.img
            src={brand.logo}
            alt={brand.companyName}
            className="h-24 w-auto max-w-[18rem] object-contain drop-shadow-[0_0_2.5rem_rgb(143_208_255/.35)]"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
        <motion.p {...rise(0.15)} className="mt-6 portrait:mt-4 text-[1.2rem] font-medium">
          {brand.companyName}
        </motion.p>
        <motion.h1 {...rise(0.25)} className="mt-10 portrait:mt-6 font-display text-[3.5rem] leading-[1.12] font-extralight tracking-tight">
          {brand.welcomeTitle}
        </motion.h1>
        <motion.p {...rise(0.35)} className="mt-6 portrait:mt-3 text-[1.2rem] text-muted">
          {brand.welcomeMessage}
        </motion.p>

        <motion.form {...rise(0.5)} onSubmit={submit} className="mt-12 portrait:mt-6 w-full max-w-[30rem]">
          <div key={error} className={`glass prism-edge flex h-[4.6rem] items-center rounded-full pr-2.5 pl-8 focus-within:[--edge:1] ${error ? 'shake' : ''}`}>
            <input
              autoFocus
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
              aria-label="Password"
              aria-invalid={Boolean(error)}
              aria-describedby="sign-in-error"
              autoComplete="current-password"
              className="h-full min-w-0 flex-1 bg-transparent text-[1.25rem] outline-none placeholder:text-muted"
            />
            <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'} className="grid size-12 place-items-center rounded-full text-muted hover:text-ink">
              {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
            <button
              type="submit"
              disabled={!password || busy}
              className="ml-1 flex h-[3.35rem] items-center gap-2.5 rounded-full bg-ink px-7 text-[1.05rem] font-medium text-canvas transition duration-300 hover:shadow-[0_.8rem_2.5rem_-.5rem_rgb(34_115_216/.55)] disabled:opacity-45"
            >
              Enter {busy ? <LoaderCircle className="size-5 animate-spin" /> : <ArrowRight className="size-5" />}
            </button>
          </div>
          <p id="sign-in-error" role="alert" className="mt-5 min-h-7 text-[1.05rem] text-danger">
            {error}
          </p>
        </motion.form>
      </div>
    </main>
  );
}
