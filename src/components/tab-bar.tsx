"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const TABS = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/browse", label: "Browse", icon: "browse" },
  { href: "/search", label: "Search", icon: "search" },
  { href: "/watchlist", label: "Watch list", icon: "bookmark" },
  { href: "/library", label: "My videos", icon: "library" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;

export function TabBar() {
  // "/browse/" and "/browse" are the same page.
  const pathname = usePathname().replace(/(.)\/$/, "$1");
  if (pathname === "/watch") return null;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, label, icon }) => {
          const active = pathname === href;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-lamp" : "text-dim"}`}
              >
                <Icon name={icon} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
