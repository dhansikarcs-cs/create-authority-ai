import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Remit — Every agent acts within its remit",
  description:
    "Manage agent permissions, monitor resource consumption, trace delegation, and enforce human-defined boundaries across autonomous AI systems.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
