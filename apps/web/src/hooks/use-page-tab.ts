"use client";

import { useSearchParams } from "next/navigation";

/** Keep sidebar links, the page tabs and browser history on the same selection. */
export function usePageTab(
  initial: string,
  tabs: readonly string[],
  aliases: Record<string, string> = {},
): [string, (tab: string) => void] {
  const requested = useSearchParams()?.get("tab") ?? initial;
  const candidate = aliases[requested] ?? requested;
  const tab = tabs.includes(candidate) ? candidate : initial;
  return [tab, (next) => {
    if (next === tab || !tabs.includes(next)) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.pushState(null, "", url);
  }];
}
