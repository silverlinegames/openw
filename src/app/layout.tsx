import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Terra Viva — 3D Open World Exploration",
  description:
    "3D open-world exploration game with realistic physics, dynamic atmospheric sky, waterfalls, reflective water, and procedural grass.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="antialiased overflow-hidden bg-[#0b131e] text-white">
        {children}
      </body>
    </html>
  );
}
