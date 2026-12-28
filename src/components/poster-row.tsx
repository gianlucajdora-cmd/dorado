import Link from "next/link";
import type { ReactNode } from "react";
import type { CatalogRow, MediaItem } from "@/types/media";

/** Query parameters rather than a path, because a static site has no page for every title. */
export function titleHref(item: Pick<MediaItem, "id" | "type">, episode?: { season: number; episode: number }): string {
  const params = new URLSearchParams({ type: item.type, id: item.id });
  if (episode) {
    params.set("s", String(episode.season));
    params.set("e", String(episode.episode));
  }
  return `/title?${params}`;
}

export function Poster({ src, title, className = "" }: { src?: string; title: string; className?: string }) {
  return (
    <div className={`relative aspect-[2/3] overflow-hidden rounded-xl bg-panel ${className}`}>
      <span className="absolute inset-0 grid place-items-center p-3 text-center text-[13px] text-dim">{title}</span>
      {src && (
        // Posters come from hosts chosen by the metadata source, already sized for cards.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={(event) => (event.currentTarget.hidden = true)}
          className="relative size-full object-cover"
        />
      )}
    </div>
  );
}

export function PosterRow({ row, large = false }: { row: CatalogRow; large?: boolean }) {
  const width = large ? "w-[56vw] max-w-60" : "w-[31vw] max-w-40";
  return (
    <section aria-label={row.title} className="mb-8">
      <h2 className="gutter mb-3 font-display text-[23px] leading-tight">{row.title}</h2>
      <ul className="gutter no-scrollbar flex snap-x scroll-px-4 gap-3 overflow-x-auto">
        {row.items.map((item) => (
          <li key={item.id} className={`shrink-0 snap-start ${width}`}>
            <PosterLink item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `note` replaces the year and rating under the title. */
export function PosterLink({ item, note }: { item: MediaItem; note?: ReactNode }) {
  const facts = [item.year, item.rating && `★ ${item.rating}`].filter(Boolean).join("  ");
  return (
    <Link href={titleHref(item)} prefetch={false} className="block active:opacity-70">
      <Poster src={item.poster} title={item.title} />
      <p className="mt-2 truncate text-[14px] font-medium">{item.title}</p>
      <div className="truncate text-[13px] text-dim tabular-nums">{note ?? (facts || "\u00a0")}</div>
    </Link>
  );
}

export function PosterRowSkeleton({ large = false }: { large?: boolean }) {
  return (
    <div aria-hidden className="mb-8 overflow-hidden">
      <div className="gutter mb-3">
        <div className="skeleton h-6 w-40 rounded" />
      </div>
      <div className="gutter flex gap-3">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className={`shrink-0 ${large ? "w-[56vw] max-w-60" : "w-[31vw] max-w-40"}`}>
            <div className="skeleton aspect-[2/3] rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
