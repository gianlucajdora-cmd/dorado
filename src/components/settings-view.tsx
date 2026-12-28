"use client";

import { useState, type ReactNode } from "react";
import { validateAddon } from "@/lib/api-client";
import { HAS_SERVER } from "@/lib/browser";
import { AppError } from "@/lib/errors";
import { PLAYER_NAMES, playersFor, type PlayerId } from "@/lib/players";
import { clearHistory, updateSettings, useHistory, useSettings } from "@/lib/storage";
import { useIsClient, useIsStandalone, usePlatform } from "@/lib/use-client";
import type { AddonSummary } from "@/types/stremio";
import { Icon } from "./icons";
import { Button, PageHeader } from "./ui";

const FIELD =
  "min-h-12 w-full rounded-xl bg-raised px-4 text-text placeholder:text-dim focus:outline-none focus:ring-2 focus:ring-lamp";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-panel p-4">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsView() {
  const isClient = useIsClient();
  return (
    <>
      <PageHeader title="Settings" />
      {isClient && (
        <div className="gutter max-w-2xl space-y-4">
          <InstallHint />
          <AddonSection />
          <TmdbSection />
          <PlaybackSection />
          <HistorySection />
          <p className="px-1 text-[13px] leading-relaxed text-dim">
            Settings, history and your watch list stay on this device. {HAS_SERVER
              ? "Your add-on link goes through this app's own server while a request is made, and is not stored there. Your TMDB key is only sent to TMDB."
              : "This app has no server, so your add-on link and TMDB key are only sent to the add-on and to TMDB."}
          </p>
        </div>
      )}
    </>
  );
}

function InstallHint() {
  const platform = usePlatform();
  const standalone = useIsStandalone();
  if (platform !== "ios" || standalone) return null;
  return (
    <Section title="Use it like an app">
      <p className="text-[15px] leading-relaxed text-dim">
        In Safari, tap Share, then Add to Home Screen. Do this before you fill in the settings below, because the Home
        Screen app keeps its own copy of them.
      </p>
    </Section>
  );
}

function AddonSection() {
  const { addon } = useSettings();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setBusy(true);
    setError("");
    try {
      updateSettings({ addon: await validateAddon(url) });
      setUrl("");
    } catch (failure) {
      setError(failure instanceof AppError ? failure.message : "The add-on could not be checked. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add-on">
      {addon && <AddonCard addon={addon} />}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="addon-url" className="mb-2 block text-[15px] text-dim">
          {addon ? "Replace it with another manifest link" : "Paste the manifest link from the add-on's configure page"}
        </label>
        <input
          id="addon-url"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          required
          placeholder="https://…/manifest.json"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          aria-describedby="addon-error"
          aria-invalid={Boolean(error)}
          className={FIELD}
        />
        <p id="addon-error" role="alert" className="mt-2 text-[14px] text-bad empty:hidden">
          {error}
        </p>
        <Button type="submit" variant={addon ? "secondary" : "primary"} disabled={busy || !url.trim()} className="mt-3 w-full">
          {busy ? "Checking the add-on" : "Check and save"}
        </Button>
      </form>
    </Section>
  );
}

function AddonCard({ addon }: { addon: AddonSummary }) {
  const rows = [
    ["Version", addon.version],
    ["Types", addon.types.join(", ") || "Any"],
    ["ID prefixes", addon.idPrefixes.join(", ") || "Any"],
    // The path usually holds debrid credentials, so only the host is shown.
    ["Host", new URL(addon.baseUrl).host],
  ];
  const usable = !addon.idPrefixes.length || addon.idPrefixes.some((prefix) => "tt".startsWith(prefix) || prefix === "tt");
  return (
    <div className="mb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold">
            <Icon name="check" width={18} height={18} className="shrink-0 text-good" />
            {addon.name}
          </p>
          {addon.description && <p className="mt-1 line-clamp-2 text-[14px] text-dim">{addon.description}</p>}
        </div>
        <Button className="shrink-0" onClick={() => updateSettings({ addon: null })}>
          Remove
        </Button>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-dim">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {!usable && (
        <p className="mt-3 text-[14px] text-lamp">
          This add-on does not list IMDb ids (tt), so it may return no streams here.
        </p>
      )}
    </div>
  );
}

function TmdbSection() {
  const { tmdbKey } = useSettings();
  const [value, setValue] = useState(tmdbKey);
  const changed = value.trim() !== tmdbKey;
  return (
    <Section title="TMDB key (optional)">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          updateSettings({ tmdbKey: value.trim() });
        }}
      >
        <label htmlFor="tmdb-key" className="mb-2 block text-[15px] leading-relaxed text-dim">
          With a key, Home shows what is trending on TMDB this week. Without one, it uses Cinemeta&apos;s popular titles.
        </label>
        <input
          id="tmdb-key"
          type="password"
          autoComplete="off"
          placeholder="API key or read access token"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className={FIELD}
        />
        <Button type="submit" disabled={!changed} className="mt-3 w-full">
          {!changed && tmdbKey ? "Saved" : "Save key"}
        </Button>
      </form>
    </Section>
  );
}

function PlaybackSection() {
  const { preferredPlayer, findSubtitles } = useSettings();
  const players = playersFor(usePlatform());
  return (
    <Section title="Playback">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>Player app to offer first</span>
        <select
          value={players.includes(preferredPlayer) ? preferredPlayer : players[0]}
          onChange={(event) => updateSettings({ preferredPlayer: event.target.value as PlayerId })}
          className="min-h-11 rounded-xl bg-raised px-3"
        >
          {players.map((player) => (
            <option key={player} value={player}>
              {PLAYER_NAMES[player]}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-2 flex min-h-11 items-center justify-between gap-4">
        <span>Look for subtitles on OpenSubtitles</span>
        <input
          type="checkbox"
          checked={findSubtitles}
          onChange={(event) => updateSettings({ findSubtitles: event.target.checked })}
          className="size-6 shrink-0 accent-lamp"
        />
      </label>
    </Section>
  );
}

function HistorySection() {
  const history = useHistory();
  const [confirming, setConfirming] = useState(false);
  return (
    <Section title="Watch history">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[15px] text-dim">
          {history.length} {history.length === 1 ? "title" : "titles"} on this device
        </p>
        <Button
          disabled={!history.length}
          onClick={() => {
            if (confirming) clearHistory();
            setConfirming(!confirming);
          }}
        >
          {confirming && history.length ? "Tap again to clear" : "Clear"}
        </Button>
      </div>
    </Section>
  );
}
