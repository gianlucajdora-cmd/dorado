"use client";

import { useState } from "react";
import { rate, removeRating, savedId, useRatings } from "@/lib/storage";
import type { MediaDetail } from "@/types/media";
import { Icon } from "./icons";
import { Button } from "./ui";

const STARS = [1, 2, 3, 4, 5] as const;
const MEANING = { 1: "Hated it", 2: "Didn't like it", 3: "It was fine", 4: "Liked it", 5: "Loved it" };

export function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex text-lamp">
      {STARS.map((star) => (
        <Icon key={star} name="star" filled={star <= value} width={16} height={16} className={star <= value ? "" : "text-line"} />
      ))}
    </span>
  );
}

export function RatingPanel({ media }: { media: MediaDetail }) {
  const id = savedId(media);
  const entry = useRatings().find((item) => item.media.id === id);
  const [moved, setMoved] = useState(false);

  return (
    <section aria-label="Your rating" className="mt-6 rounded-2xl bg-panel p-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{entry ? "Your rating" : "Seen it? Rate it"}</h2>
        {entry && (
          <Button
            onClick={() => {
              removeRating(id);
              setMoved(false);
            }}
          >
            Remove
          </Button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <div role="radiogroup" aria-label="Stars" className="-ml-2 flex">
          {STARS.map((star) => (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={entry?.stars === star}
              aria-label={`${star} ${star === 1 ? "star" : "stars"}, ${MEANING[star]}`}
              onClick={() => {
                if (rate(media, star)) setMoved(true);
              }}
              className={`grid size-12 place-items-center ${entry && star <= entry.stars ? "text-lamp" : "text-dim"}`}
            >
              <Icon name="star" filled={Boolean(entry && star <= entry.stars)} width={32} height={32} strokeWidth={1.4} />
            </button>
          ))}
        </div>
        {entry && <p className="text-[15px] text-dim">{MEANING[entry.stars]}</p>}
      </div>
      <p role="status" className="text-[14px] text-dim empty:hidden">
        {moved && entry ? "Moved from your watch list to Rated." : ""}
      </p>
    </section>
  );
}
