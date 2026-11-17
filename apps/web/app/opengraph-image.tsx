import { ImageResponse } from "next/og";

export const alt = "Toolkit — Good work, without the busywork";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column",
      justifyContent: "center", padding: 80, color: "#17233B",
      background: "linear-gradient(125deg, #f7f9ff 0%, #e8efff 100%)",
      fontFamily: "Arial, sans-serif",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 54, fontWeight: 700 }}>
        <div style={{ width: 72, height: 72, borderRadius: 18, background: "#2855D8", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 55 }}>+</div>
        Toolkit
      </div>
      <div style={{ marginTop: 60, display: "flex", flexDirection: "column", fontSize: 72, fontWeight: 700, letterSpacing: -3, lineHeight: 1.1 }}>
        <span>Good work, without</span><span>the busywork.</span>
      </div>
      <div style={{ marginTop: 32, fontSize: 30, color: "#4B5D80" }}>
        Useful tools for documents, data, writing, and the web.
      </div>
    </div>,
    size,
  );
}
