import type { CSSProperties } from "react";
const paths = {
  copy: "M9 9h12v12H9ZM5 15H3V3h12v2",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M6 18 18 6",
  edit: "m16 3 5 5-12 12-6 1 1-6ZM14 5l5 5",
  play: "m8 5 11 7-11 7Z",
  pause: "M8 5v14M16 5v14",
  back: "m14 6-6 6 6 6",
  down: "m6 9 6 6 6-6",
  check: "m5 12 4 4L19 6",
  checkCircle: "m8 12 3 3 5-6M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  alertCircle: "M12 7v6M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  loader: "M21 12a9 9 0 1 1-9-9",
  upload: "M12 16V3m-4 4 4-4 4 4M4 16v5h16v-5",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
  clock: "M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M20 21v-2a4 4 0 0 0-3-4M13 3a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  calendar: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2",
  volume: "m11 5-6 4H2v6h3l6 4ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14",
  key: "M15 7a4 4 0 1 1-2 3L5 18H2v-3l7-7a4 4 0 0 1 6-1Z",
  exit: "M9 4H3v16h6M13 8l4 4-4 4M8 12h13",
  refresh: "M20 7V3l-4 4M20 7a9 9 0 1 0 1 8",
  quote: "M4 5h6v7H6v6H2v-7ZM16 5h6v7h-4v6h-4v-7Z",
  file: "M14 2H4v20h16V8ZM14 2v6h6M8 13h8M8 17h6",
  info: "M12 11v6M12 7h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  wave: "M3 10v4M7 6v12M12 2v20M17 7v10M21 10v4",
  menu: "M4 6h16M4 12h16M4 18h16",
} as const;
export function Icon({
  name,
  size = 18,
  style,
}: {
  name: keyof typeof paths;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
