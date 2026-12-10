"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, 10_000);
  return () => clearInterval(id);
}

const format = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function Clock() {
  // Empty on the server, so there's no hydration mismatch; filled in once the page runs in the browser.
  const time = useSyncExternalStore(subscribe, format, () => "");
  return <time suppressHydrationWarning>{time}</time>;
}
