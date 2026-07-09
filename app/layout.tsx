import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "PriceSimLab — Multi-Platform Ride Pricing Simulator",
  description:
    "Dynamic pricing simulation for Tesla, Uber, Waymo, and Lyft. Compare economics across cities, model revenue, margin, conversion, and fleet utilization before deploying a price change.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-tesla-dark font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
