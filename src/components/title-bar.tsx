"use client";

import { useEffect, useState } from "react";
import { BackButton } from "./ui";

/** Roughly where the page's own heading has scrolled away. */
const SOLID_AFTER_PX = 200;

/** Floats over the picture at first, then becomes a solid bar so that the page does not run under the back button. */
export function TitleBar({ title }: { title?: string }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const update = () => setSolid(window.scrollY > SOLID_AFTER_PX);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <div
      className={`fixed inset-x-0 top-0 z-20 border-b pt-[env(safe-area-inset-top)] transition-colors ${
        solid ? "border-line bg-ink/90 backdrop-blur-xl" : "pointer-events-none border-transparent"
      }`}
    >
      <div className="flex items-center gap-2 py-1.5 pr-4 pl-[max(0.75rem,env(safe-area-inset-left))]">
        <BackButton className="pointer-events-auto shrink-0" />
        <p aria-hidden className={`truncate font-semibold transition-opacity ${solid ? "" : "opacity-0"}`}>
          {title}
        </p>
      </div>
    </div>
  );
}
