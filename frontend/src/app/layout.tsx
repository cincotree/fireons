import type { Metadata } from "next";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";
import Navigation from "@/components/Navigation";
import { AuthProvider } from "@/contexts/AuthContext";

import { Raleway } from "next/font/google";

import "./globals.css";

const customFont = Raleway({ weight: ["300", "400", "500", "600", "700"], subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Fireons", template: "%s | Fireons" },
  description: "Fireons",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${customFont.className} antialiased`}
        style={{ fontFamily: `${customFont.style.fontFamily}, "Dirham Sign"` }}
      >
        <AuthProvider>
          <AnalyticsTracker />
          <Navigation />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
