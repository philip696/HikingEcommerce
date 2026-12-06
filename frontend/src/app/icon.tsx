import { ImageResponse } from "next/og";

import { CRATER_PATH } from "@/components/logo";

// The favicon: the crater mark in ink on stone, drawn in code (no image file).
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#E9E4DA",
          borderRadius: 14,
        }}
      >
        <svg width="48" height="42" viewBox="0 0 32 28" fill="none">
          <path d={CRATER_PATH} stroke="#22241F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
