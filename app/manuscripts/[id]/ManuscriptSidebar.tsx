"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavGroup } from "./manuscript-nav";

/**
 * Sidebar for a manuscript: Editorial Desk pages and every manuscript tool.
 * On phones it collapses behind a "Sections" toggle above the content.
 */
export default function ManuscriptSidebar({
  groups,
  activeKey,
}: {
  groups: NavGroup[];
  /** Explicit active item (manuscript page). Otherwise matched by path (desk pages). */
  activeKey?: string;
}) {
  const pathname = usePathname();
  const isActive = (key: string, href: string) =>
    activeKey ? key === activeKey : !href.includes("?") && pathname === href;
  const activeLabel =
    groups.flatMap((g) => g.items).find((i) => isActive(i.key, i.href))?.label ?? "Sections";

  const list = (
    <div className="space-y-4">
      {groups.map((group, gi) => {
        const holdsActive = group.items.some((i) => isActive(i.key, i.href));
        return (
          <details key={group.title} open={gi === 0 || holdsActive} className="group">
            <summary className="mb-1.5 flex cursor-pointer list-none items-center justify-between px-3 text-xs font-medium text-muted hover:text-foreground">
              {group.title}
              <span aria-hidden className="transition-transform group-open:rotate-90">
                &rsaquo;
              </span>
            </summary>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item.key, item.href);
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
                        active
                          ? "bg-accent/10 font-medium text-accent"
                          : "text-foreground/75 hover:bg-foreground/[.05] hover:text-foreground"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.mark === "done" && (
                        <span className={`text-[11px] text-emerald-700 dark:text-emerald-400`}>
                          Done
                        </span>
                      )}
                      {item.mark === "next" && (
                        <span className={`text-[11px] font-semibold text-accent`}>
                          Next
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );

  return (
    <nav aria-label="Manuscript sections">
      <details className="rounded-md border border-black/10 bg-paper md:hidden dark:border-white/15 dark:bg-white/5">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
          {activeLabel} <span className="text-black/45 dark:text-white/45">· all sections</span>
        </summary>
        <div className="border-t border-black/10 p-2 dark:border-white/10">{list}</div>
      </details>
      <div className="hidden md:sticky md:top-6 md:block">{list}</div>
    </nav>
  );
}
