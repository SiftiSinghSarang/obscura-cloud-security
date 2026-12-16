import { cn } from "@/lib/utils";

export type CloudProvider = "aws" | "azure" | "gcp";

const PROVIDER_META: Record<CloudProvider, { label: string; short: string }> = {
  aws: { label: "Amazon Web Services", short: "AWS" },
  azure: { label: "Microsoft Azure", short: "Azure" },
  gcp: { label: "Google Cloud Platform", short: "GCP" },
};

export function ProviderIcon({
  provider,
  showLabel = false,
  className,
}: {
  provider: CloudProvider;
  showLabel?: boolean;
  className?: string;
}) {
  const meta = PROVIDER_META[provider];

  return (
    <span
      className={cn("inline-flex items-center gap-1.5", className)}
      title={meta.label}
    >
      {provider === "aws" && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="24" height="24" rx="6" fill="#FBF2DA" />
          <path
            d="M5.5 15.2C8.8 17.5 14.9 17.7 18.4 15.4"
            stroke="#C96A1B"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M16.9 14.3L19.1 15.1L17.9 17.2"
            stroke="#C96A1B"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="12"
            y="12.5"
            textAnchor="middle"
            fontSize="6.7"
            fontWeight="700"
            fontFamily="Manrope, sans-serif"
            fill="#350C28"
          >
            aws
          </text>
        </svg>
      )}

      {provider === "azure" && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="24" height="24" rx="6" fill="#F2E8FA" />
          <path
            d="M10.4 5.8L5.6 17.6H9.2L12.7 9.2L10.4 5.8Z"
            fill="#501B3D"
          />
          <path
            d="M11.6 6.2L15.1 14.2L10.3 17.6H18.5L13.1 6.2H11.6Z"
            fill="#7B2465"
          />
        </svg>
      )}

      {provider === "gcp" && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="24" height="24" rx="6" fill="#F3DFE2" />
          <path
            d="M9.1 16.8H16.2C18 16.8 19.3 15.5 19.3 13.8C19.3 12.2 18.1 10.9 16.5 10.8C15.9 8.6 13.9 7.1 11.6 7.1C9.2 7.1 7.2 8.7 6.7 10.9C5.5 11.3 4.7 12.4 4.7 13.8C4.7 15.5 6.1 16.8 7.9 16.8H9.1Z"
            stroke="#501B3D"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12.9" r="1.9" fill="#FFAB65" />
        </svg>
      )}

      {showLabel && (
        <span className="text-xs font-medium text-text-primary">{meta.short}</span>
      )}
    </span>
  );
}
