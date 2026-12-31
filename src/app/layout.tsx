import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { PwaRegistration } from "@/components/pwa-registration";
import "./globals.css";

const manrope = localFont({
  src: "./fonts/Manrope-Variable.ttf",
  variable: "--font-manrope",
  weight: "200 800",
  style: "normal",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Worth Reimagined", template: "%s | Worth Reimagined" },
  description: "Food lifecycle management, waste prevention and community redistribution.",
  applicationName: "Worth Reimagined",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Worth Reimagined" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#163d31" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={manrope.variable}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-4">Skip to content</a>
        {children}
        <PwaRegistration />
        <Analytics />
      </body>
    </html>
  );
}
