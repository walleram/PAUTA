import { cx } from "../lib/format";

interface BrandMarkProps {
  size?: number;
  color?: string;
  className?: string;
}

/**
 * Símbolo de PAU◉TA: anillo, punto central y playhead vertical.
 *
 * La geometría replica `brand.rs`: radio 31, vástagos de 11 y trazo 6.82 sobre
 * un lienzo de 100 unidades. Se dibuja como SVG para no depender de la fuente
 * del sistema y para conservar el mismo aspecto en macOS y Windows.
 */
export function BrandMark({ size = 24, color = "var(--pt-brand)", className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      className={cx("shrink-0", className)}
      aria-hidden="true"
    >
      <line x1="50" y1="9.5" x2="50" y2="19" stroke={color} strokeWidth="4.96" strokeLinecap="round" />
      <line x1="50" y1="81" x2="50" y2="90.5" stroke={color} strokeWidth="4.96" strokeLinecap="round" />
      <circle cx="50" cy="50" r="31" stroke={color} strokeWidth="6.82" />
      <circle cx="50" cy="50" r="12.4" fill={color} />
    </svg>
  );
}

interface BrandWordmarkProps {
  size?: number;
  className?: string;
  textColor?: string;
  markColor?: string;
}

/**
 * Wordmark `PAU◉TA`. El tamaño corresponde al cuerpo tipográfico; el símbolo
 * se escala para que el anillo mida 0.48× del cuerpo, como en `brand.rs`.
 */
export function BrandWordmark({
  size = 20,
  className,
  textColor = "currentColor",
  markColor = "var(--pt-brand)",
}: BrandWordmarkProps) {
  return (
    <span
      className={cx("inline-flex select-none items-center", className)}
      style={{
        color: textColor,
        fontSize: size,
        fontWeight: 700,
        letterSpacing: "-0.025em",
        lineHeight: 1,
      }}
      aria-label="PAU◉TA Studio"
    >
      <span>PAU</span>
      <BrandMark
        size={size * 0.78}
        color={markColor}
        className="mx-[0.055em]"
      />
      <span>TA</span>
    </span>
  );
}

interface BrandTrackedProps {
  size?: number;
  tracking?: number;
  className?: string;
  color?: string;
}

export function BrandTracked({
  size = 8,
  tracking = 0.28,
  className,
  color = "var(--pt-text-3)",
}: BrandTrackedProps) {
  return (
    <span
      className={cx("select-none font-semibold uppercase", className)}
      style={{
        color,
        fontSize: size,
        letterSpacing: `${tracking}em`,
        lineHeight: 1.3,
        textIndent: `${tracking}em`,
      }}
    >
      Studio
    </span>
  );
}

interface BrandLockupProps {
  size?: number;
  className?: string;
  textColor?: string;
  markColor?: string;
  studioColor?: string;
}

export function BrandLockup({
  size = 30,
  className,
  textColor = "currentColor",
  markColor = "var(--pt-brand)",
  studioColor = "var(--pt-text-3)",
}: BrandLockupProps) {
  return (
    <div className={cx("flex flex-col items-center", className)}>
      <BrandWordmark size={size} textColor={textColor} markColor={markColor} />
      <BrandTracked size={Math.max(7, size * 0.22)} tracking={0.32} color={studioColor} className="mt-1.5" />
    </div>
  );
}
