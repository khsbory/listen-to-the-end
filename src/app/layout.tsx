import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Listen to the End",
  description: "Compare festival sessions and confirm your choice.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
