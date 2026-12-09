// src/components/ui/Button.tsx — the app's button. Styles live in fields.ts (buttonClasses), so a
// hand-built <button> or <Link> styled with buttonClasses looks exactly like this one.
// Old props still work: color="cyan" (and no color) is primary, "gray" is secondary, "white" is
// white, and variant="outline" is outline. New code can pass `look` ("primary" | "secondary" | "outline" |
// "danger" | "soft" | "white" | "ghost") and `size` ("sm" | "md" | "lg").
import Link from "next/link";
import clsx from "clsx";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./fields";

const fromColor = { cyan: "primary", gray: "secondary", white: "white" } as const;

type ButtonProps = (
  | { variant?: "solid"; color?: keyof typeof fromColor }
  | { variant: "outline"; color?: "gray" }
) & { look?: ButtonVariant; size?: ButtonSize } & (
    | Omit<React.ComponentPropsWithoutRef<typeof Link>, "color">
    | (Omit<React.ComponentPropsWithoutRef<"button">, "color"> & { href?: undefined })
  );

export function Button({ className, variant = "solid", color, look, size = "md", ...props }: ButtonProps) {
  const resolved: ButtonVariant = look ?? (variant === "outline" ? "outline" : fromColor[(color as keyof typeof fromColor) ?? "cyan"]);
  className = clsx(buttonClasses(resolved, size), className);
  return typeof props.href === "undefined" ? (
    <button className={className} {...(props as React.ComponentPropsWithoutRef<"button">)} />
  ) : (
    <Link className={className} {...(props as React.ComponentPropsWithoutRef<typeof Link>)} />
  );
}
