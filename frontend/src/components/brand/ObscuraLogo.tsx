import { cn } from "@/lib/utils";

interface ObscuraLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Original sculptural SVG emblem inspired by an intertwined editorial ribbon
 * forming an abstract "O" in burgundy, plum, accent purple, and soft lavender.
 */
export function ObscuraLogo({ compact = false, className }: ObscuraLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="OBSCURA ribbon emblem"
        className="shrink-0"
      >
        {/* Soft lavender trailing ribbon fold */}
        <path
          d="M11.5 9.2C16.2 4.6 24.4 5.4 28.1 11.2C31.2 16 29.5 22.9 24.2 26.2C20.2 28.7 15.1 28.3 11.9 25.1"
          stroke="#C99AE5"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        {/* Primary burgundy sculptural ribbon loop */}
        <path
          d="M24.8 10.6C20.2 6.3 12.1 7.1 8.4 12.9C5.1 18 6.8 25.2 12.3 28.3C17.4 31.1 24.1 29.7 27.6 24.6"
          stroke="#501B3D"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        {/* Inner accent purple woven crest */}
        <path
          d="M12.5 18.8C13.6 13.7 19.2 11.4 23.4 14.3C26.4 16.4 26.5 20.9 23.4 23C19.6 25.6 14.2 23.8 12.5 18.8Z"
          stroke="#7B2465"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        {/* Warm apricot focal bead */}
        <circle cx="24.9" cy="11.1" r="2.1" fill="#FFAB65" />
      </svg>

      {!compact && (
        <span className="font-serif text-[19px] font-semibold tracking-[0.16em] text-text-primary">
          OBSCURA
        </span>
      )}
    </div>
  );
}
