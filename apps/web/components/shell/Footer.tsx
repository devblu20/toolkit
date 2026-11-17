import Link from "next/link";
import { product } from "@/lib/config";
import { guestTesting } from "@/lib/api";
export function Footer() { return <footer className="footer"><div className="container footer-inner"><div><strong style={{ color: "#17233B" }}>{product.name}</strong><div>Small tools. Better working days.</div></div><div className="footer-links"><Link href="/tools">All tools</Link><Link href="/pricing">Pricing</Link><Link href="/dashboard">{guestTesting ? "Recent results" : "Dashboard"}</Link><span>Private file downloads expire after 24 hours</span></div></div></footer>; }
