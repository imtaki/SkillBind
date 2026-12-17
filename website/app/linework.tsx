import type { SVGProps } from "react";
export const artwork = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/engraving.svg`;

export function ArrowUpRight({
  size = 16,
  ...props
}: { size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M4.25 11.75 11.75 4.25M5.5 4.25h6.25V10.5" />
    </svg>
  );
}

export function ArrowDown({
  size = 16,
  ...props
}: { size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M8 2.75v10.5M3.75 9 8 13.25 12.25 9" />
    </svg>
  );
}

export function CopyGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="6.25" y="6.25" width="8.5" height="8.5" />
      <path d="M11.75 6.25V3.25h-8.5v8.5h3" />
    </svg>
  );
}

export function CheckGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m3.25 9.5 3.75 3.75 7.75-8.5" />
    </svg>
  );
}

export function DownGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m3 5 4 4 4-4" />
    </svg>
  );
}

export function SeamBand() {
  return (
    <div className="seam" aria-hidden="true">
      <svg
        viewBox="0 0 1440 168"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
        role="presentation"
      >
        <defs>
          <clipPath id="seam-top">
            <rect width="1440" height="84" />
          </clipPath>
          <clipPath id="seam-bottom">
            <rect y="84" width="1440" height="84" />
          </clipPath>
        </defs>
        <rect width="1440" height="84" fill="#09251d" />
        <rect y="84" width="1440" height="84" fill="#e9efe7" />
        <g clipPath="url(#seam-top)">
          <g
            fill="none"
            stroke="#d6bc88"
            strokeWidth="0.9"
            opacity="0.64"
            strokeLinecap="round"
          >
            <use href={`${artwork}#ribbon`} />
          </g>
          <use
            href={`${artwork}#seal-engraving`}
            transform="translate(590 -46) scale(0.866667)"
            style={{ color: "#d6bc88" }}
          />
        </g>
        <g clipPath="url(#seam-bottom)">
          <g
            fill="none"
            stroke="#123c32"
            strokeWidth="0.9"
            opacity="0.5"
            strokeLinecap="round"
          >
            <use href={`${artwork}#ribbon`} />
          </g>
          <use
            href={`${artwork}#seal-engraving`}
            transform="translate(590 -46) scale(0.866667)"
            style={{ color: "#123c32" }}
          />
        </g>
      </svg>
    </div>
  );
}
