/**
 * Brand colors for the official-page / social chips on movie, series and
 * actor details ("Официален сайт", IMDb, Facebook, Instagram, X, TikTok,
 * YouTube). At rest a chip is tinted with its brand (colored icon, faint
 * brand border and fill); on hover it fills with the brand color, like the
 * networks' own buttons. The site's own link ("homepage") stays white.
 * Full class strings on purpose so Tailwind picks them up.
 * The mobile app's `brandChipStyle` (lib/widgets/brand_chip.dart) uses the
 * same colors.
 */
export type ChipBrand = "homepage" | "imdb" | "facebook" | "instagram" | "x" | "tiktok" | "youtube";

export const CHIP_BASE =
  "group/chip flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-all duration-300 hover:-translate-y-0.5";

export const BRAND_CHIP: Record<ChipBrand, { chip: string; icon: string }> = {
  homepage: {
    chip: "border-white/10 bg-white/[0.04] text-foreground/80 hover:border-white hover:bg-white hover:text-neutral-900",
    icon: "",
  },
  imdb: {
    chip: "border-[#F5C518]/30 bg-[#F5C518]/[0.08] text-foreground/85 hover:border-[#F5C518] hover:bg-[#F5C518] hover:text-black hover:shadow-[0_8px_24px_-8px_#F5C518]",
    icon: "text-[#F5C518] group-hover/chip:text-black",
  },
  facebook: {
    chip: "border-[#1877F2]/35 bg-[#1877F2]/10 text-foreground/85 hover:border-[#1877F2] hover:bg-[#1877F2] hover:text-white hover:shadow-[0_8px_24px_-8px_#1877F2]",
    icon: "text-[#4B95F7] group-hover/chip:text-white",
  },
  instagram: {
    chip: "border-[#DD2A7B]/35 bg-[#DD2A7B]/10 text-foreground/85 hover:border-transparent hover:bg-gradient-to-tr hover:from-[#F58529] hover:via-[#DD2A7B] hover:to-[#8134AF] hover:text-white hover:shadow-[0_8px_24px_-8px_#DD2A7B]",
    icon: "text-[#E4405F] group-hover/chip:text-white",
  },
  x: {
    chip: "border-white/15 bg-white/[0.05] text-foreground/85 hover:border-white hover:bg-white hover:text-black",
    icon: "text-white group-hover/chip:text-black",
  },
  tiktok: {
    chip: "border-[#FE2C55]/35 bg-[#25F4EE]/[0.06] text-foreground/85 hover:border-[#FE2C55] hover:bg-[#FE2C55] hover:text-white hover:shadow-[0_8px_24px_-8px_#FE2C55]",
    icon: "text-white [filter:drop-shadow(1px_1px_0_#FE2C55)_drop-shadow(-1px_-1px_0_#25F4EE)] group-hover/chip:[filter:none]",
  },
  youtube: {
    chip: "border-[#FF0000]/35 bg-[#FF0000]/10 text-foreground/85 hover:border-[#FF0000] hover:bg-[#FF0000] hover:text-white hover:shadow-[0_8px_24px_-8px_#FF0000]",
    icon: "text-[#FF3B3B] group-hover/chip:text-white",
  },
};
