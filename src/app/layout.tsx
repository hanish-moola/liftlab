import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { APP_NAME } from "../config/app";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Call over or under on past workouts with sample friends. Play points only.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
