import type { Brand as BrandInfo } from '../services/types';

export function Brand({ brand, className = '' }: { brand: BrandInfo; className?: string }) {
  return (
    <div className={`flex min-w-0 items-center gap-3 ${className}`}>
      {brand.logo && <img src={brand.logo} alt={brand.companyName} className="h-[1.7em] w-auto max-w-[10em] shrink-0 object-contain" />}
      <span className={brand.logo ? 'sr-only' : 'truncate font-medium tracking-tight'}>{brand.companyName}</span>
    </div>
  );
}
