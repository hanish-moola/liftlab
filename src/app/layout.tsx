import type { Metadata } from "next";
import type { ReactNode } from "react";
import { APP_NAME } from "../config/app";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Over/under calls on your own workouts. Play points only.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
