import type { Metadata } from "next";
import "./globals.css";
import "./customer/customer-workspace.css";
import { AppProviders } from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  title: "Black Market Digital Studio",
  description:
    "Turning Vision Into Technology. Black Market builds thoughtful websites, useful software, and connected digital experiences.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#070B14] text-[#F8FAFC] font-sans antialiased selection:bg-[#1677FF]/30 selection:text-[#F8FAFC]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
