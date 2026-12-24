import type { Metadata } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers/AppProviders";

const interfaceFont = Inter({
  subsets: ["latin"],
  variable: "--font-noir-sans",
  display: "swap",
});
const displayFont = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-noir-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Black Market Digital Studio",
  description:
    "Turning Vision Into Technology. Black Market builds thoughtful websites, useful software, and connected digital experiences.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${interfaceFont.variable} ${displayFont.variable}`}>
      <head>
        <link
          rel="preload"
          href="/assets/chakra-petch.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-screen bg-[#070B14] text-[#F8FAFC] font-sans antialiased selection:bg-[#1677FF]/30 selection:text-[#F8FAFC]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
