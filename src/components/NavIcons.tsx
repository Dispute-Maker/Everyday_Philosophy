interface NavIconProps {
  active?: boolean;
  className?: string;
}

export function HomeIcon({ active = false, className = "" }: NavIconProps) {
  if (active) {
    return (
      <svg
        className={className}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M3.4 10.6 12 3.5l8.6 7.1a1 1 0 0 1 .4.8v8.1a1.5 1.5 0 0 1-1.5 1.5h-4.75v-5.75a2.75 2.75 0 0 0-5.5 0V21H4.5A1.5 1.5 0 0 1 3 19.5v-8.1a1 1 0 0 1 .4-.8Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3.75 10.5 12 3.75l8.25 6.75v8.75a1.25 1.25 0 0 1-1.25 1.25H5a1.25 1.25 0 0 1-1.25-1.25V10.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.5 20.5v-5.25a2.5 2.5 0 0 1 5 0v5.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ExploreIcon({ active = false, className = "" }: NavIconProps) {
  if (active) {
    return (
      <svg
        className={className}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="12" r="9.25" fill="currentColor" />
        <path
          d="m15.75 8.25-2.15 5.35-5.35 2.15 2.15-5.35 5.35-2.15Z"
          fill="var(--ep-nav-active-bg, #f6ebd4)"
        />
        <circle cx="12" cy="12" r="1.15" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="m15.5 8.5-2.05 4.95-4.95 2.05 2.05-4.95L15.5 8.5Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WriteIcon({ active = false, className = "" }: NavIconProps) {
  if (active) {
    return (
      <svg
        className={className}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M11.5 4.5H6A2.25 2.25 0 0 0 3.75 6.75V18A2.25 2.25 0 0 0 6 20.25h11.25A2.25 2.25 0 0 0 19.5 18v-5.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17.25 3.6a1.85 1.85 0 0 1 2.62 2.62L11.6 14.5l-3.45.85.85-3.45 8.25-8.3Z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M11.5 4.75H6A2.25 2.25 0 0 0 3.75 7v11A2.25 2.25 0 0 0 6 20.25h11A2.25 2.25 0 0 0 19.25 18v-5.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.35 3.85a1.8 1.8 0 0 1 2.55 2.55l-8.1 8.1-3.3.8.8-3.3 8.05-8.15Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SavedIcon({ active = false, className = "" }: NavIconProps) {
  if (active) {
    return (
      <svg
        className={className}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M6.25 4.75A1.75 1.75 0 0 1 8 3h8a1.75 1.75 0 0 1 1.75 1.75v15.55a.6.6 0 0 1-.94.5L12 17.55l-4.81 3.25a.6.6 0 0 1-.94-.5V4.75Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M6.5 5A1.75 1.75 0 0 1 8.25 3.25h7.5A1.75 1.75 0 0 1 17.5 5v15l-5.5-3.65L6.5 20V5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ProfileIcon({ active = false, className = "" }: NavIconProps) {
  if (active) {
    return (
      <svg
        className={className}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="8" r="3.75" fill="currentColor" />
        <path
          d="M4.75 19.75c1.35-3.45 4.05-5.1 7.25-5.1s5.9 1.65 7.25 5.1a.65.65 0 0 1-.6.9H5.35a.65.65 0 0 1-.6-.9Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="8.25"
        r="3.5"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M5 19.75c1.45-3.3 4.05-4.95 7-4.95s5.55 1.65 7 4.95"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ChevronDownIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
