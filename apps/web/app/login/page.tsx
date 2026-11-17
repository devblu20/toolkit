import { redirect } from "next/navigation";
import { guestTesting } from "@/lib/api";
import type { Metadata } from "next";
import { LoginForm } from "@/components/shell/LoginForm";
export const metadata: Metadata = { title: "Sign up and log in" };
export default function LoginPage() { if (guestTesting) redirect("/tools"); return <div className="container" style={{ maxWidth: 620 }}><div className="page-intro" style={{ textAlign: "center" }}><span className="eyebrow">One account for every tool</span><h1 className="page-title">Your tools, together.</h1><p>Sign in with an email link or Google to keep your tools and results in one place.</p></div><LoginForm /></div>; }
