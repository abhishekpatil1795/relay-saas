import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Relay — A little clarity. A lot of progress.",
  description: "Your team's projects, priorities and progress, together in one workspace.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
