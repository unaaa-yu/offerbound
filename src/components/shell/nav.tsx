"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PixelIcon } from "@/components/pixel/PixelIcon";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/today", label: "Today", icon: "sun" },
  { href: "/lists", label: "Lists", icon: "book" },
  { href: "/log", label: "Log", icon: "check" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
] as const;

export function Nav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              active && "bg-accent text-accent-foreground",
            )}
          >
            <PixelIcon shape={item.icon} size={14} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
