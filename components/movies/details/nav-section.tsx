import type { TranslationKey } from "@/lib/i18n/dictionary";

/**
 * Marks a block of the details page as a stop in <SectionNav>. A plain
 * wrapper (no border, no vertical padding), so the section's own margins
 * collapse through it. On xl it keeps a right gutter free for <SectionNav>'s
 * dots (the rail shows only once the header is scrolled past, so the
 * header — "overview" — needs none).
 */
export function NavSection({
  id,
  label,
  children,
}: {
  id: string;
  label: TranslationKey;
  children: React.ReactNode;
}) {
  return (
    <div id={id} data-nav-section={label} className={`scroll-mt-24 ${id === "overview" ? "" : "xl:pr-10"}`}>
      {children}
    </div>
  );
}
