interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * Clean, high-legibility open book icon for Everyday Philosophy,
 * crafted to match the stroke weight and crisp geometry of NavIcons.
 */
export function BrandLogo({ className = "", size = 24 }: BrandLogoProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.75 5.75A2 2 0 0 1 4.75 3.75H9.5A2.5 2.5 0 0 1 12 6.25V19.75A2 2 0 0 0 10 17.75H4.75A2 2 0 0 1 2.75 15.75V5.75Z"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21.25 5.75A2 2 0 0 0 19.25 3.75H14.5A2.5 2.5 0 0 0 12 6.25V19.75A2 2 0 0 1 14 17.75H19.25A2 2 0 0 0 21.25 15.75V5.75Z"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
