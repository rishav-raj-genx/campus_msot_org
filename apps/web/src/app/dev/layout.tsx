import { notFound } from "next/navigation";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { devRoutesEnabled } from "@/lib/dev-routes";

export const metadata: Metadata = {
  title: "Dev gallery",
  robots: { index: false, follow: false },
};

/** /dev/* exists only in development with ENABLE_DEV_ROUTES=true; otherwise every page is a 404. */
export default function DevLayout({ children }: { children: ReactNode }) {
  if (!devRoutesEnabled()) notFound();
  return children;
}
