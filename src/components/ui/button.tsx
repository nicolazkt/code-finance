import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function Button({
  className,
  type = "button",
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm font-medium",
        "focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "disabled:pointer-events-none",
        className,
      )}
      {...props}
    />
  );
}
