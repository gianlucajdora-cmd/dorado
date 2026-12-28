"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { searchTitles } from "@/lib/api-client";
import { rememberPath } from "@/lib/browser";
import { useSettings } from "@/lib/storage";
import { useAsync } from "@/lib/use-async";
import { Icon } from "./icons";
import { PosterLink } from "./poster-row";
import { ErrorNotice, Notice, PageHeader } from "./ui";

const TYPING_PAUSE_MS = 350;

export function SearchView() {
  const initialQuery = useSearchParams().get("q") ?? "";
  const { tmdbKey } = useSettings();
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = text.trim();
      setQuery(next);
      rememberPath(next ? `/search?q=${encodeURIComponent(next)}` : "/search");
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const results = useAsync(query.length >= 2 ? `search|${tmdbKey}|${query}` : null, (signal) =>
    searchTitles(query, tmdbKey, signal),
  );

  return (
    <>
      <PageHeader title="Search" />
      <form
        role="search"
        className="gutter sticky top-0 z-10 bg-ink pt-[env(safe-area-inset-top)] pb-4"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(text.trim());
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <label className="flex items-center gap-2 rounded-xl bg-panel px-3 text-dim focus-within:ring-2 focus-within:ring-lamp">
          <Icon name="search" width={20} height={20} />
          <span className="sr-only">Title or IMDb id</span>
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Title or IMDb id"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-12 w-full appearance-none bg-transparent text-text placeholder:text-dim focus:outline-none"
          />
        </label>
      </form>

      <div className="gutter" aria-live="polite">
        {results.loading && (
          <div aria-label="Searching" className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
            {Array.from({ length: 9 }, (_, index) => (
              <div key={index} className="skeleton aspect-[2/3] rounded-xl" />
            ))}
          </div>
        )}
        {results.error && <ErrorNotice title="Search failed" error={results.error} onRetry={results.retry} />}
        {results.data?.length === 0 && (
          <Notice title={`Nothing found for “${query}”`}>Check the spelling, or paste an IMDb id such as tt1254207.</Notice>
        )}
        {results.data?.map((row) => (
          <section key={row.id} className="mb-8">
            <h2 className="mb-3 font-display text-[23px] leading-tight">{row.title}</h2>
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 lg:grid-cols-7">
              {row.items.map((item) => (
                <li key={item.id} className="min-w-0">
                  <PosterLink item={item} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
