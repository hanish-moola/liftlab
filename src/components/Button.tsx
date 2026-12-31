import Link from "next/link";
import type { ComponentProps } from "react";
import styles from "./Button.module.css";

type ButtonProps = {
  variant?: "primary" | "secondary";
} & ((ComponentProps<"button"> & { href?: never }) | ComponentProps<typeof Link>);

export function Button({ variant = "primary", className, ...props }: ButtonProps) {
  const classes = [styles.button, styles[variant], className].filter(Boolean).join(" ");
  if (props.href !== undefined) {
    return <Link className={classes} {...props} />;
  }
  return <button type="button" className={classes} {...props} />;
}
