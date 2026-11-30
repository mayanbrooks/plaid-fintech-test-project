import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = {
  title: "Daybook — See your spending day by day",
  description: "A spending calendar that makes your daily money habits easier to see.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
