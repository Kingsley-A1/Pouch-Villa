import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SOCIAL_IMAGE_SIZE, type SocialLayout } from "@/lib/social-pages";

const INK = "#171717";
const RED = "#e30613";
const PAPER = "#fcfaf8";
const ASSETS = join(process.cwd(), "src/server/social-assets");

const layouts = {
  editorial: { panel: 400, background: RED, motif: "#a80510", maxFont: 120 },
  catalogue: { panel: 330, background: "#b9020c", motif: "#870009", maxFont: 106 },
  utility: { panel: 246, background: RED, motif: "#a80510", maxFont: 86 },
} as const;

function titleSize(title: string, maxFont: number) {
  const length = Array.from(title).length;
  if (length <= 12) return maxFont;
  if (length <= 24) return Math.min(maxFont, 92);
  if (length <= 44) return Math.min(maxFont, 70);
  return 52;
}

export async function renderSocialCard(
  title: string,
  layout: SocialLayout,
): Promise<ImageResponse> {
  const [logoFile, font] = await Promise.all([
    readFile(join(ASSETS, "logo.png")),
    readFile(join(ASSETS, "plus-jakarta-sans-800-latin.ttf")),
  ]);
  const logo = `data:image/png;base64,${logoFile.toString("base64")}`;
  const options = {
    ...SOCIAL_IMAGE_SIZE,
    fonts: [{ name: "Plus Jakarta Sans", data: font, weight: 800 as const }],
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  };

  if (layout === "home") {
    return new ImageResponse(
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
          background: "#fff",
        }}
      >
        {/* ImageResponse embeds the supplied asset into the PNG on the server. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" width={415} height={327} />
      </div>,
      options,
    );
  }

  const style = layouts[layout];
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        background: PAPER,
        color: INK,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 800,
      }}
    >
      <div
        style={{
          display: "flex",
          flex: 1,
          position: "relative",
          alignItems: "center",
          padding: "136px 56px 136px 68px",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo}
          alt=""
          width={155}
          height={122}
          style={{ position: "absolute", top: 50, left: 68 }}
        />
        <div
          style={{
            display: "flex",
            width: "100%",
            fontSize: titleSize(title, style.maxFont),
            letterSpacing: "-0.045em",
            lineHeight: 1.06,
            overflowWrap: "break-word",
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 16,
            background: RED,
            borderTop: "5px solid white",
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          width: style.panel,
          height: "100%",
          position: "relative",
          overflow: "hidden",
          background: style.background,
        }}
      >
        <svg
          width="460"
          height="650"
          viewBox="0 0 460 650"
          style={{ position: "absolute", top: -44, left: 34 }}
        >
          <g transform="rotate(-15 220 288)">
            <rect
              x="37"
              y="38"
              width="370"
              height="541"
              rx="55"
              fill="none"
              stroke={style.motif}
              strokeWidth="18"
            />
            <circle cx="108" cy="126" r="27" fill="none" stroke={style.motif} strokeWidth="10" />
            <circle cx="181" cy="126" r="27" fill="none" stroke={style.motif} strokeWidth="10" />
            <circle cx="108" cy="198" r="27" fill="none" stroke={style.motif} strokeWidth="10" />
            <path
              d="M46 491 C103 499 133 449 198 470 C259 492 314 427 398 455 L398 522 Q398 572 348 572 H96 Q46 572 46 522 Z"
              fill={style.motif}
            />
          </g>
        </svg>
      </div>
    </div>,
    options,
  );
}
