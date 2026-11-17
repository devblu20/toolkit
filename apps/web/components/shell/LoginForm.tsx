"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiEnabled, apiJson } from "@/lib/api";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [devToken, setDevToken] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!apiEnabled) return;
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) return;
    setLoading(true);
    apiJson("/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(() => router.replace("/dashboard"))
      .catch((error) => setMessage(error.message))
      .finally(() => setLoading(false));
  }, [router]);
  if (!apiEnabled) return <div className="card" style={{ padding: 30, textAlign: "center" }}><div className="notice">This local front-end preview has no connected account service. Start the Compose stack to enable sign-in.</div><Link className="btn btn-primary" href="/tools" style={{ marginTop: 22 }}>Explore tools →</Link></div>;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setLoading(true); setMessage(""); setDevToken("");
    try { const result = await apiJson<{ message: string; development_token?: string }>("/auth/request-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }); setMessage(result.message); if (result.development_token) setDevToken(result.development_token); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not send the link"); }
    finally { setLoading(false); }
  };
  return <div className="card shadow-card" style={{ padding: 30 }}><form onSubmit={submit}><label className="field-label" htmlFor="login-email">Email address</label><input id="login-email" className="field" type="email" required autoComplete="email" placeholder="you@business.com" value={email} onChange={(event) => setEmail(event.target.value)} /><button className="btn btn-primary" type="submit" disabled={loading} style={{ width: "100%", marginTop: 16 }}>{loading ? "Please wait..." : "Email me a sign-in link"}</button></form>{process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true" && <><div style={{ display: "flex", alignItems: "center", gap: 12, margin: "22px 0", color: "#526077", fontSize: 13 }}><span style={{ flex: 1, height: 1, background: "#DCE4F0" }} />or<span style={{ flex: 1, height: 1, background: "#DCE4F0" }} /></div><a className="btn btn-secondary" href="/api/auth/google" style={{ width: "100%" }}>Continue with Google</a></>}{message && <p className="notice" role="status" style={{ marginTop: 18 }}>{message}</p>}{devToken && <p className="privacy-note">Local development link: <Link className="text-link" href={`/login?token=${encodeURIComponent(devToken)}`}>Sign in now →</Link></p>}</div>;
}
