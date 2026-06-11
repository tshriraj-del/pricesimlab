import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "PriceSimLab — Tesla Robotaxi Pricing Simulator",
  description:
    "Dynamic pricing simulation & scenario-planning engine for an autonomous ride network. Model revenue, margin, conversion, and fleet utilization before deploying a price change.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-tesla-dark font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
