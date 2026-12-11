import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEXORA — Digital Studio",
  description:
    "NEXORA Digital Studio client and staff workspaces, protected by centralized authentication, role-based access control, and staff multi-factor verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#070B14] text-[#F8FAFC] font-sans antialiased selection:bg-[#1677FF]/30 selection:text-[#F8FAFC]">
        {children}
      </body>
    </html>
  );
}
