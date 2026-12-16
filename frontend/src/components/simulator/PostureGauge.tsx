import { motion, useReducedMotion } from "framer-motion";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";

interface PostureGaugeProps {
  score: number;
  label: string;
  tone?: "ivory" | "plum";
}

/**
 * Editorial animated semicircular Security Posture Gauge (0-100).
 */
export function PostureGauge({ score, label, tone = "ivory" }: PostureGaugeProps) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 70;
  const circumference = Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  const isPlum = tone === "plum";
  const trackColor = isPlum ? "rgba(243, 223, 226, 0.22)" : "#EFE0E5";
  const arcColor = isPlum ? "#FFAB65" : "#501B3D";

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[108px] w-[184px]">
        <svg viewBox="0 0 180 105" className="h-full w-full overflow-visible" aria-hidden="true">
          <path
            d="M 20 90 A 70 70 0 0 1 160 90"
            fill="none"
            stroke={trackColor}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <motion.path
            d="M 20 90 A 70 70 0 0 1 160 90"
            fill="none"
            stroke={arcColor}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={
              prefersReducedMotion
                ? { strokeDashoffset: targetOffset }
                : { strokeDashoffset: circumference }
            }
            animate={{ strokeDashoffset: targetOffset }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">
          <AnimatedCounter
            value={clamped}
            decimals={1}
            className={
              isPlum
                ? "font-serif text-4xl font-semibold text-white leading-none"
                : "font-serif text-4xl font-semibold text-text-primary leading-none"
            }
          />
          <span
            className={
              isPlum
                ? "mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-blush/80"
                : "mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted"
            }
          >
            {label}
          </span>
        </div>
      </div>
    </div>
  );
}
