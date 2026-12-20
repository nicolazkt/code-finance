"use client";

import { useSyncExternalStore } from "react";
import { formatDynamicGreeting } from "@/lib/greeting";

const noopSubscribe = () => () => {};

function currentLocalHour(): number {
  return new Date().getHours();
}

export function GreetingHeading({
  displayName,
  fallbackHour,
}: {
  displayName: string | null;
  fallbackHour: number;
}) {
  const hour = useSyncExternalStore(
    noopSubscribe,
    currentLocalHour,
    () => fallbackHour,
  );

  return (
    <h1 className="text-[1.75rem] leading-[1.08] font-semibold tracking-[-0.045em] text-balance sm:text-4xl lg:text-[2.65rem]">
      {formatDynamicGreeting(hour, displayName)}
    </h1>
  );
}
