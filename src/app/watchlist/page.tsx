import type { Metadata } from "next";
import { Suspense } from "react";
import { WatchlistView } from "@/components/watchlist-view";

export const metadata: Metadata = { title: "Watch list" };

export default function WatchlistPage() {
  return (
    <Suspense>
      <WatchlistView />
    </Suspense>
  );
}
