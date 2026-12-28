"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { countVisit } from "@/lib/usage";

export function UsageCount({ website }: { website: string }) {
  const pathname = usePathname();
  useEffect(() => countVisit(website, pathname), [website, pathname]);
  return null;
}
