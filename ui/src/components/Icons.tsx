import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "editor"
  | "graph"
  | "table"
  | "calendar"
  | "dubcard"
  | "settings"
  | "search"
  | "play"
  | "pause"
  | "back"
  | "forward"
  | "sun"
  | "moon"
  | "chevron"
  | "plus"
  | "download"
  | "command"
  | "check"
  | "alert"
  | "film"
  | "users"
  | "clock"
  | "layers"
  | "close"
  | "save"
  | "refresh"
  | "switch"
  | "panel"
  | "list"
  | "skip-back"
  | "skip-forward"
  | "frame-back"
  | "frame-forward"
  | "speed-down"
  | "speed-normal"
  | "speed-up"
  | "wave"
  | "loop-in"
  | "loop-out";

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

const paths: Record<IconName, ReactNode> = {
  editor: (
    <>
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  graph: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M9 3v18M15 3v18" />
    </>
  ),
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 4v16" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  dubcard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8" cy="11" r="2" />
      <path d="M5.5 16c.7-1.5 1.6-2.2 2.5-2.2s1.8.7 2.5 2.2M13 10h5M13 13h5M13 16h3" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.1 2.1-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-3v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L6.6 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H5.3v-3h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L6.6 8l2.1-2.1.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2h3v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1L18.8 8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2v3h-.2a1.7 1.7 0 0 0-1.5 1Z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  play: <path d="m8 5 11 7-11 7V5Z" />,
  pause: (
    <>
      <path d="M9 5v14M15 5v14" />
    </>
  ),
  back: (
    <>
      <path d="M19 12H5M11 18l-6-6 6-6" />
    </>
  ),
  forward: (
    <>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  download: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
    </>
  ),
  command: <path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z" />,
  check: <path d="m5 12 4 4L19 6" />,
  alert: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17h.01" />
    </>
  ),
  film: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M3 15h18M8 4v16M16 4v16" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c.7-3.3 2.7-5 6-5s5.3 1.7 6 5M16 5.5a3 3 0 0 1 0 5.5M17 15c2.2.5 3.5 2.2 4 5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  save: (
    <>
      <path d="M5 3h11l3 3v15H5V3Z" />
      <path d="M8 3v6h7V3M8 21v-7h8v7" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.7-4L3 10" />
      <path d="M3 5v5h5M4 13a8 8 0 0 0 14.7 4L21 14" />
      <path d="M21 19v-5h-5" />
    </>
  ),
  switch: (
    <>
      <path d="M4 8h14M14 4l4 4-4 4" />
      <path d="M20 16H6M10 12l-4 4 4 4" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d="m14 9 3 3-3 3" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  "skip-back": (
    <>
      <path d="M19 5v14L8 12l11-7Z" />
      <path d="M5 5v14" />
    </>
  ),
  "skip-forward": (
    <>
      <path d="M5 5v14l11-7L5 5Z" />
      <path d="M19 5v14" />
    </>
  ),
  "frame-back": (
    <>
      <path d="M16 5v14" />
      <path d="M20 5 9 12l11 7V5Z" />
    </>
  ),
  "frame-forward": (
    <>
      <path d="M8 5v14" />
      <path d="M4 5l11 7L4 19V5Z" />
    </>
  ),
  "speed-down": (
    <>
      <path d="m14 6-6 6 6 6M20 6l-6 6 6 6" />
    </>
  ),
  "speed-normal": (
    <>
      <path d="M4 8v8M20 8v8M8 12h8" />
    </>
  ),
  "speed-up": (
    <>
      <path d="m10 6 6 6-6 6M4 6l6 6-6 6" />
    </>
  ),
  wave: (
    <>
      <path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4" />
    </>
  ),
  "loop-in": (
    <>
      <path d="M4 8h9a5 5 0 0 1 0 10H8" />
      <path d="m8 14-4 4 4 4" />
    </>
  ),
  "loop-out": (
    <>
      <path d="M20 8h-9a5 5 0 0 0 0 10h5" />
      <path d="m16 14 4 4-4 4" />
    </>
  ),
};

export function Icon({ name, size = 16, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
