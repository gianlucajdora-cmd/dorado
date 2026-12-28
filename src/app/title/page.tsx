import type { Metadata } from "next";
import { Suspense } from "react";
import { TitlePage } from "@/components/title-view";

export const metadata: Metadata = { title: "Details" };

export default function Page() {
  return (
    <Suspense>
      <TitlePage />
    </Suspense>
  );
}
