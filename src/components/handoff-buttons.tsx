"use client";

import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { PLAYER_NAMES, playerLink, playersFor } from "@/lib/players";
import { recordHandoff, useSettings } from "@/lib/storage";
import { usePlatform } from "@/lib/use-client";
import type { PlaybackSession } from "@/types/media";
import type { StremioSubtitle } from "@/types/stremio";
import { Icon } from "./icons";
import { Button, buttonStyles } from "./ui";

export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <Button className={className} onClick={async () => setState((await copyText(text)) ? "copied" : "failed")}>
      <Icon name={state === "copied" ? "check" : "copy"} width={18} height={18} />
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : label}</span>
    </Button>
  );
}

interface Props {
  session: PlaybackSession;
  subtitle?: StremioSubtitle;
  /** Makes the preferred player the main action. */
  highlight?: boolean;
}

export function HandoffButtons({ session, subtitle, highlight = false }: Props) {
  const platform = usePlatform();
  const { preferredPlayer } = useSettings();
  const available = playersFor(platform);
  const players = [...available].sort((a, b) => Number(b === preferredPlayer) - Number(a === preferredPlayer));

  return (
    <div className="grid grid-cols-2 gap-2">
      {players.map((player, index) => (
        <a
          key={player}
          href={playerLink(player, platform, session.stream.url, subtitle)}
          onClick={() => recordHandoff(session, PLAYER_NAMES[player])}
          className={highlight && index === 0 ? `${buttonStyles.primary} col-span-2` : buttonStyles.secondary}
        >
          <Icon name="open" width={18} height={18} />
          {highlight && index === 0 ? `Open in ${PLAYER_NAMES[player]}` : PLAYER_NAMES[player]}
        </a>
      ))}
      <CopyButton
        text={session.stream.url}
        label="Copy URL"
        className={(players.length + (highlight ? 1 : 0)) % 2 === 0 ? "col-span-2" : ""}
      />
    </div>
  );
}
