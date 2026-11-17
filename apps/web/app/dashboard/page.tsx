import type { Metadata } from "next";
import { DashboardContent } from "@/components/shell/DashboardContent";

export const metadata: Metadata = { title: "Dashboard", description: "Your saved tools, recent results, and credits." };
export default function DashboardPage() { return <DashboardContent />; }
