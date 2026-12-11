"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface EditorNavItem {
  slug: string;
  label: string;
  hint: string;
  status?: "done" | "next" | null;
}

/**
 * Sidebar for the Editorial Desk: one page per expert. On narrow screens it
 * becomes a scrollable row of tabs above the content.
 */
export default function EditorsSidebar({
  manuscriptId,
  items,
}: {
  manuscriptId: string;
  items: EditorNavItem[];
}) {
  const pathname = usePathname();
  const base = `/manuscripts/${manuscriptId}/editors`;

  return (
    <nav aria-label="Editors" className="md:sticky md:top-6">
      <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1 md:mx-0 md:flex-col md:overflow-visible md:pb-0">
        {items.map((item) => {
          const href = item.slug ? `${base}/${item.slug}` : base;
          const active = pathname === href;
          return (
            <li key={item.slug || "overview"} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-md px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-accent text-white"
                    : "text-black/75 hover:bg-accent/10 hover:text-accent dark:text-white/75"
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-medium">{item.label}</span>
                  {item.status === "done" && (
                    <span className={`text-[11px] ${active ? "text-white/80" : "text-emerald-700 dark:text-emerald-400"}`}>
                      Done
                    </span>
                  )}
                  {item.status === "next" && (
                    <span className={`text-[11px] font-semibold ${active ? "text-white" : "text-accent"}`}>
                      Next
                    </span>
                  )}
                </span>
                <span
                  className={`hidden text-xs md:block ${active ? "text-white/80" : "text-black/50 dark:text-white/50"}`}
                >
                  {item.hint}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
