import { cn } from "@/lib/utils";

const AFEX_RED = "#e1261c";

interface AfexBrandProps {
  className?: string;
  /** Color for the `AFE` + top-X strokes. Defaults to `currentColor` so it adapts to dark/light surfaces. */
  wordmarkColor?: string;
}

/**
 * Geometric `X` emblem extracted from the AFEX wordmark — charcoal/foreground
 * top chevron paired with the `#e1261c` bottom chevron.
 */
export function AfexMark({
  className,
  wordmarkColor = "currentColor",
}: AfexBrandProps) {
  return (
    <svg
      viewBox="0 0 46 45"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path
        d="M1.5 0H10.5L23 16.5L35.5 0H44.5L27.5 22.5H18.5L1.5 0Z"
        fill={wordmarkColor}
      />
      <path
        d="M23 16.5L45.5 45H35.5L23 28.5L10.5 45H0.5L23 16.5Z"
        fill={AFEX_RED}
      />
    </svg>
  );
}

/**
 * Full AFEX wordmark (`AFEX` with the split `#e1261c` lower X chevron).
 */
export function AfexLogo({
  className,
  wordmarkColor = "currentColor",
}: AfexBrandProps) {
  return (
    <svg
      viewBox="0 0 159 45"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="AFEX"
    >
      {/* A */}
      <path
        d="M19 0H27L46 45H37.5L32 31.5H17.2L19.6 25.8H29.6L23 9.5L8.5 45H0L19 0Z"
        fill={wordmarkColor}
      />
      {/* F */}
      <path
        d="M48 0H78V7H56V21H76.5V27.5H56V45H48V0Z"
        fill={wordmarkColor}
      />
      {/* E */}
      <path
        d="M81 0H111V7H88.5V21H109V27.5H88.5V38H111V45H81V0Z"
        fill={wordmarkColor}
      />
      {/* X top chevron */}
      <path
        d="M114 0H123L135.5 16.5L148 0H157L140 22.5H131L114 0Z"
        fill={wordmarkColor}
      />
      {/* X bottom chevron */}
      <path
        d="M135.5 16.5L158 45H148L135.5 28.5L123 45H113L135.5 16.5Z"
        fill={AFEX_RED}
      />
    </svg>
  );
}
