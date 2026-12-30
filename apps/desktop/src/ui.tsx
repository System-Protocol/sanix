/**
 * Small reusable building blocks: icons, tooltip, logo, health ring, sparkline, bars,
 * chips and cards. They contain no business logic, only presentation.
 */
import type { ReactNode } from "react";
import type { Level } from "./insights";

/**
 * Icons, as raw SVG path data (24x24 grid, outline style). Keeping them inline avoids
 * loading an icon library and works offline.
 */
const ICONS = {
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  mem: '<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 11v2M10 11v2M14 11v2M18 11v2M6 17v2M18 17v2"/>',
  disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  net: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M2 9a15 15 0 0 1 20 0"/>',
  gpu: '<rect x="2" y="6" width="18" height="11" rx="2"/><circle cx="11" cy="11.5" r="3"/><path d="M22 9v5M5 20v-3M9 20v-3"/>',
  temp: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>',
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  alert: '<path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
} as const;
export type IconName = keyof typeof ICONS;

/** Renders one of the icons above. Colour follows the surrounding text colour. */
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);

/**
 * Information bubble: shows an explanation on mouse hover or keyboard focus.
 * `tabIndex={0}` makes it reachable with the Tab key, which keeps it accessible.
 */
export function Info({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <span className="info" tabIndex={0}>
      <Icon name="info" size={15} />
      <span role="tooltip" className="tip">
        {title && <b>{title}</b>}
        {children}
      </span>
    </span>
  );
}

/**
 * The SANIX logo: a microchip inspected by a magnifying glass, with a heartbeat line.
 * It is the same artwork as the application icon (served from `public/logo.png`).
 */
export function Logo({ size = 32 }: { size?: number }) {
  return <img src="/logo.png" width={size} height={size} alt="SANIX" className="logo" draggable={false} />;
}

/** Circular gauge showing the health score. The arc colour follows the status level. */
export function Ring({ value, level, label, size = 176 }: { value: number; level: Level; label: string; size?: number }) {
  const radius = size / 2 - 12;
  const circumference = 2 * Math.PI * radius;
  // A dash offset hides part of the circle: 0 = full circle, `circumference` = empty.
  const offset = circumference * (1 - Math.min(100, Math.max(0, value)) / 100);
  return (
    <div className={`ring ${level}`} style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle className="ring-bg" cx={size / 2} cy={size / 2} r={radius} />
        <circle
          className="ring-fg"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} /* start the arc at 12 o'clock */
        />
      </svg>
      <div className="ring-c">
        <b>{Math.round(value)}</b>
        <small>{label}</small>
      </div>
    </div>
  );
}

/** Number of points kept for the live sparklines (one per second, so 60 seconds). */
export const HIST = 60;

/** Tiny line chart without axes. `max` fixes the scale (0 = scale to the data). */
export function Spark({ data, max }: { data: number[]; max: number }) {
  const top = Math.max(max, ...data, 1);
  const points = data.map((v, i) => `${(i / (HIST - 1)) * 200},${40 - (v / top) * 38}`).join(" ");
  return (
    <svg viewBox="0 0 200 40" className="spark" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Horizontal progress bar coloured by status level. */
export const Bar = ({ pct, level }: { pct: number; level: Level }) => (
  <div className="bar">
    <div className={`fill ${level}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
  </div>
);

/** Small coloured status label such as "Normal" or "Critical". */
export const Chip = ({ level, children }: { level: Level; children: ReactNode }) => <span className={`chip ${level}`}>{children}</span>;

/** A titled panel. If `info` is given, an information bubble appears next to the title. */
export const Card = ({ title, info, children, className = "" }: { title?: ReactNode; info?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>
    {title && (
      <h2>
        {title}
        {info && <Info>{info}</Info>}
      </h2>
    )}
    {children}
  </section>
);
