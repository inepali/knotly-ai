// src/app/opengraph-image.tsx — the default 1200×630 share image for every public page that doesn't
// set its own (vendor pages use their cover photo). Text only, so it needs no image files or fonts.
import { ImageResponse } from "next/og";

export const alt = "Knotly: wedding vendors in Charlotte and the Carolinas";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "linear-gradient(135deg, #ecfeff 0%, #ffffff 55%, #fffbeb 100%)",
          color: "#111827",
        }}
      >
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: "#0e7490" }}>Knotly</div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>
          Wedding vendors in Charlotte &amp; the Carolinas
        </div>
        <div style={{ display: "flex", marginTop: 32, fontSize: 34, color: "#4b5563" }}>
          Post your wedding once. Vendors who are free on your date send estimates.
        </div>
      </div>
    ),
    size
  );
}
