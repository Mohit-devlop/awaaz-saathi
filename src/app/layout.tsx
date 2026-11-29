import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Awaaz Saathi – India's Voice-First AI Assistant",
  description:
    "Your Voice. Your Language. Your Digital Future. Multilingual voice-first AI assistant for farmers, shopkeepers, senior citizens, and every Indian citizen.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased selection:bg-orange-500/20 selection:text-orange-600 dark:selection:text-orange-300">
        {children}
      </body>
    </html>
  );
}
