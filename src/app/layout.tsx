import type { Metadata, Viewport } from "next";
import { PwaRegistration } from "@/components/pwa-registration";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Worth | See potential. Create opportunity.", template: "%s | Worth" },
  description: "Food lifecycle management, waste prevention and community redistribution.",
  applicationName: "Worth",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Worth" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#163d31" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-4">Skip to content</a>
        {children}
        <PwaRegistration />
      </body>
    </html>
  );
}
