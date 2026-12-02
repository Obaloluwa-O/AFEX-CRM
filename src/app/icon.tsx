import { ImageResponse } from "next/og";

// Replaces the default Next.js favicon with the AFEX brand mark —
// white rounded square with the two-tone AFEX X-mark (#54565b / #e1261c)
// — matching the sidebar logo in `src/components/layout/sidebar.tsx`. Next.js
// renders this at build time and auto-injects <link rel="icon"> into <head>.
//
// This route takes precedence over src/app/favicon.ico, which is the
// Next.js default and can stay on disk harmlessly (or be removed).

export const runtime = "edge";
export const size = { width: 32, height: 32 };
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
          background: "#ffffff",
          border: "1px solid #e4e4e7",
          borderRadius: 6,
        }}
      >
        <svg width="20" height="20" viewBox="0 0 46 45" fill="none">
          <path
            d="M1.5 0H10.5L23 16.5L35.5 0H44.5L27.5 22.5H18.5L1.5 0Z"
            fill="#54565b"
          />
          <path
            d="M23 16.5L45.5 45H35.5L23 28.5L10.5 45H0.5L23 16.5Z"
            fill="#e1261c"
          />
        </svg>
      </div>
    ),
    { ...size },
  );
}
