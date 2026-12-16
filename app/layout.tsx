import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "VIGIL — Continuous Authority for Autonomous AI",
  description:
    "Manage agent permissions, monitor resource consumption, trace delegation, and enforce human-defined boundaries across autonomous AI systems.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
