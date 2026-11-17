import { product } from "@/lib/config";

export function AdSlot({ placement }: { placement: "beside-result" | "below-tool" }) {
  if (!product.features.ads) return null;
  return <aside className="card side-card" aria-label="Advertisement" data-placement={placement}><span className="tag tag-neutral">ADVERTISEMENT</span></aside>;
}
