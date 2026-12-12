import { ArrowUpRight } from 'lucide-react';
import type { AdBanner } from '../types/cinema';

interface AdSlotProps {
  ad: AdBanner | null | undefined;
  className?: string;
}

export function AdSlot({ ad, className = '' }: AdSlotProps) {
  if (!ad || !ad.active) return null;

  const handleClick = async () => {
    try {
      await fetch(`/api/ads/${encodeURIComponent(ad.id)}/click`, {
        method: 'POST',
      });
    } catch {
      // Non-blocking analytics
    }
  };

  return (
    <aside
      aria-label="Рекламный блок"
      className={`rounded-2xl border border-white/[0.08] bg-[#101614] p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="text-[11px] font-medium tracking-wider text-[#7A8882] uppercase">
            Реклама
          </div>
          <h3 className="text-base font-semibold leading-snug text-[#F1F5F3]">
            {ad.title}
          </h3>
          <p className="text-sm leading-relaxed text-[#9AA7A1] max-w-2xl">
            {ad.description}
          </p>
        </div>

        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleClick}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#1B7A58]/50 bg-[#132A22] px-4 py-2.5 text-sm font-medium text-[#DDF5EA] transition-colors duration-150 hover:bg-[#1B7A58] hover:text-white whitespace-nowrap"
        >
          <span>{ad.ctaText || 'Перейти'}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0" />
        </a>
      </div>
    </aside>
  );
}
