import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { getListedTools } from "@/lib/registry";
import { product } from "@/lib/config";

export const metadata: Metadata = { title: { default: product.name, template: `%s | ${product.name}` }, description: "A growing library of useful tools for documents, data, writing, and the web." };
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
