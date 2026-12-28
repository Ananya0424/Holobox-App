import { LoaderCircle, Smartphone } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { Ambient } from '../components/Ambient';
import { tryDisplayUnlock } from '../services/api';
import type { Brand } from '../services/types';

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 1, delay, ease: [0.22, 1, 0.36, 1] as const },
});

export function HoloboxSignIn({ brand, onSignedIn }: { brand: Brand; onSignedIn: () => void }) {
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
          Enter the access password on your phone to begin.
        </motion.p>

        <motion.div {...rise(0.5)} className="glass prism-edge mt-12 portrait:mt-8 inline-flex h-[4.2rem] items-center gap-3.5 rounded-full px-8 text-[1.1rem] text-muted">
          <Smartphone className="size-5 text-ink" />
          <span>Waiting for phone sign-in</span>
          <LoaderCircle className="size-4.5 animate-spin text-ink/60" />
        </motion.div>
      </div>
    </main>
  );
}
