import Link from "next/link";
import { product } from "@/lib/config";

export function UpgradePrompt({ reason }: { reason: "limit" | "save" }) {
  if (!product.features.upgrades) return null;
  return <div className="notice">{reason === "limit" ? `You've reached the preview limit. The proposed Free plan allows ${product.plans.free.utilityRunsPerDay} utility runs per day.` : "Want to keep results and favourites?"} <Link className="text-link" href={reason === "limit" ? "/pricing" : "/login"}>{reason === "limit" ? "See plans" : "Join the preview"} →</Link></div>;
}
