import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ANABATIC: alpine ridge soaring",
  description:
    "Fly a 15-metre sailplane over a procedural 6 km alpine range. Hunt thermals, ridge-soar the windward cliffs, thread three gates and land on a high mountain airstrip. No engine, no assets, all generated in code.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#17395e",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
