// src/components/ui/fields.ts — Knotly's control styles, in one place (ui-ux-pro-max audit).
// Every button, text box, checkbox and label in the app uses these, so screens stay consistent.
// Colors: cyan-700 for the main action (white text 5.4:1), gray-900 for dark actions, gray-300
// borders, gray-500 placeholders, a cyan-700 focus ring. Sizes: 36 / 40 / 48 px tall.

/** Text input / select / textarea. 16px text on phones (no iOS zoom), 14px from `sm` up. */
export const fieldClasses =
  "block min-h-10 w-full appearance-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 placeholder:text-gray-500 focus:border-cyan-700 focus:ring-1 focus:ring-cyan-700 focus:outline-hidden disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500 sm:text-sm";

/** A compact text box for filters and table rows. Same look, shorter, not full width. */
export const fieldSmClasses =
  "block min-h-9 appearance-none rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-500 focus:border-cyan-700 focus:ring-1 focus:ring-cyan-700 focus:outline-hidden disabled:cursor-not-allowed disabled:bg-gray-50";

/** Checkbox / radio. */
export const checkClasses = "size-4 rounded border-gray-400 text-cyan-700 focus:ring-cyan-700 focus:ring-offset-0";

/** Label above a field. */
export const labelClasses = "mb-1.5 block text-sm font-medium text-gray-900";
/** Label beside a checkbox or radio. */
export const inlineLabelClasses = "flex items-center gap-2 text-sm text-gray-800";
/** Helper text under a field. */
export const hintClasses = "mt-1 text-xs text-gray-600";

// A white surface on the gray-50 page.
export const panelClasses = "rounded-2xl bg-white shadow-xl shadow-gray-900/5 ring-1 ring-gray-900/5";

export type ButtonVariant = "primary" | "secondary" | "outline" | "danger" | "dangerOutline" | "success" | "soft" | "white" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const buttonBase =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:cursor-not-allowed disabled:opacity-40";

const buttonSizes: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3 text-sm",
  md: "min-h-10 px-4 text-sm",
  lg: "min-h-12 px-5 text-base",
};

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-cyan-700 text-white hover:bg-cyan-800 active:bg-cyan-900",
  secondary: "bg-gray-900 text-white hover:bg-gray-800 active:bg-gray-950",
  outline: "border border-gray-300 bg-white text-gray-800 hover:border-gray-400 hover:bg-gray-50 active:bg-gray-100",
  danger: "bg-red-600 text-white hover:bg-red-700 active:bg-red-800",
  dangerOutline: "border border-red-300 bg-white text-red-700 hover:border-red-400 hover:bg-red-50 active:bg-red-100",
  success: "bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900",
  soft: "bg-cyan-50 text-cyan-800 hover:bg-cyan-100 active:bg-cyan-200",
  white: "bg-white text-cyan-900 hover:bg-white/90 active:bg-white/80",
  ghost: "text-gray-700 hover:bg-gray-100 active:bg-gray-200",
};

/** Class string for anything that looks like a button (a <button>, a <Link>, a <label> for a file input). */
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md") {
  return `${buttonBase} ${buttonSizes[size]} ${buttonVariants[variant]}`;
}

/** Pill toggles and filter chips: one selected look (cyan-700) everywhere. */
export function chipClasses(selected: boolean) {
  return `inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:cursor-not-allowed disabled:opacity-40 ${
    selected ? "bg-cyan-700 text-white" : "bg-white text-gray-800 ring-1 ring-gray-300 hover:ring-gray-400"
  }`;
}
