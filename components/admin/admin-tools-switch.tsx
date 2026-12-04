"use client";

import { useAdminSwitch } from "@/lib/use-admin";

/**
 * Admin only: turns every admin tool on the site on or off (lib/admin-tools.ts).
 * Off = nothing admin is drawn or fetched; only the small 🛠 to turn it back on.
 */
export function AdminToolsSwitch({ className = "" }: { className?: string }) {
  const { show, enabled, setEnabled } = useAdminSwitch();
  if (!show) return null;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => setEnabled(!enabled)}
      className={`inline-flex items-center gap-2 text-xs font-semibold ${className}`}
      title={enabled ? "Изключи админ инструментите (нищо админско не се зарежда)" : "Включи админ инструментите"}
    >
      <span className={`relative h-4 w-7 rounded-full transition ${enabled ? "bg-emerald-400" : "bg-white/25"}`}>
        <span className={`absolute top-0.5 size-3 rounded-full bg-white transition-all ${enabled ? "left-3.5" : "left-0.5"}`} />
      </span>
      Админ инструменти: {enabled ? "вкл." : "изкл."}
    </button>
  );
}
