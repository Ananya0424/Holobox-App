import { Smartphone } from 'lucide-react';
import type { PairingInfo } from '../services/types';

export function PairingCard({ pairing, className = '' }: { pairing: PairingInfo; className?: string }) {
  return (
    <section className={`glass prism-edge rounded-[1.75rem] ${className}`} aria-label="Connect a phone">
      <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink/5 text-ink">
        <Smartphone className="size-7" strokeWidth={1.5} />
      </div>
      <div className="min-w-0">
        <h2 className="font-display text-[1.3rem] leading-snug font-light">Connect your phone</h2>
        <p className="mt-2 leading-relaxed text-muted">
          On the same Wi-Fi, open
          <span className="mt-1 block font-medium text-ink">{pairing.address.replace(/^http:\/\//, '')}</span>
          and enter your password.
        </p>
      </div>
    </section>
  );
}
