interface VyroLogoProps {
  size?: number;
  withWordmark?: boolean;
}

export function VyroLogo({ size = 40, withWordmark = false }: VyroLogoProps) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="60" height="60" rx="16" stroke="currentColor" strokeWidth="2.5" />
        <path
          d="M19 20L32 45L45 20"
          stroke="currentColor"
          strokeWidth="4.2"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <circle cx="32" cy="18" r="2.5" fill="currentColor" />
      </svg>
      {withWordmark && (
        <span className="text-lg font-semibold tracking-[0.18em] text-white whitespace-nowrap">
          VYRO
        </span>
      )}
    </div>
  );
}
