import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Boligvagt",
  description: "Copenhagen rental market: daily top 10 and price history",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
