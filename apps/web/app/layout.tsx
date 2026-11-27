import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { getListedTools } from "@/lib/registry";
import { product } from "@/lib/config";

const description = "A growing library of useful tools for documents, data, writing, and the web.";
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: product.name, template: `%s | ${product.name}` },
  description,
  openGraph: { title: product.name, description, siteName: product.name, type: "website" },
  twitter: { card: "summary_large_image", title: product.name, description },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      {/* Browser extensions such as Grammarly can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <Header tools={getListedTools()} />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
