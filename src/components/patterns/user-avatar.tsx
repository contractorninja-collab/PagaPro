"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function initialsOf(label: string | null | undefined): string {
  const trimmed = label?.trim();
  if (!trimmed) return "PR";
  const parts = trimmed.split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return `${first}${second}`.toUpperCase() || "PR";
}

/**
 * A person, round: their photo when they have one, otherwise their initials on
 * brand blue. Size and text size come from `className` (e.g. "h-7 w-7 text-[11px]").
 * A photo that fails to load (removed, or not visible to this viewer) falls
 * back to initials rather than a broken image.
 */
export function UserAvatar({
  url,
  label,
  className,
}: {
  url: string | null | undefined;
  label: string | null | undefined;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const showPhoto = Boolean(url) && !failed;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-brand-blue font-bold text-white",
        className,
      )}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private, already-sized image behind auth; next/image adds nothing here.
        <img
          src={url!}
          alt=""
          className="h-full w-full object-cover"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden>{initialsOf(label)}</span>
      )}
    </span>
  );
}
