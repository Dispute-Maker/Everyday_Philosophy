import type { SVGProps } from "react";

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
  filled?: boolean;
}

export function SmoothUpvoteIcon({
  size = 17,
  filled = false,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M10 3.25C9.55 3.25 9.13 3.45 8.84 3.8L3.65 10.1C3.11 10.75 3.57 11.75 4.42 11.75H7.25V15.75C7.25 16.44 7.81 17 8.5 17H11.5C12.19 17 12.75 16.44 12.75 15.75V11.75H15.58C16.43 11.75 16.89 10.75 16.35 10.1L11.16 3.8C10.87 3.45 10.45 3.25 10 3.25Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SmoothDownvoteIcon({
  size = 17,
  filled = false,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M10 16.75C10.45 16.75 10.87 16.55 11.16 16.2L16.35 9.9C16.89 9.25 16.43 8.25 15.58 8.25H12.75V4.25C12.75 3.56 12.19 3 11.5 3H8.5C7.81 3 7.25 3.56 7.25 4.25V8.25H4.42C3.57 8.25 3.11 9.25 3.65 9.9L8.84 16.2C9.13 16.55 9.55 16.75 10 16.75Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SmoothCommentIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M10 3.25C5.99 3.25 2.75 6.13 2.75 9.68C2.75 11.46 3.56 13.07 4.88 14.24C4.98 14.33 5.03 14.47 4.99 14.6L4.38 16.86C4.29 17.2 4.63 17.5 4.96 17.36L7.44 16.3C7.56 16.25 7.7 16.24 7.83 16.27C8.52 16.45 9.25 16.55 10 16.55C14.01 16.55 17.25 13.67 17.25 10.12C17.25 6.13 14.01 3.25 10 3.25Z"
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SmoothShareIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M12.25 4.25L16.75 8.5L12.25 12.75"
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 8.5H10.25C6.66 8.5 4 11.02 3.5 14.75C4.88 12.66 7.12 11.5 10.25 11.5H12.25"
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SmoothBookmarkIcon({
  size = 16,
  filled = false,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M5.5 4.75C5.5 3.92 6.17 3.25 7 3.25H13C13.83 3.25 14.5 3.92 14.5 4.75V16.25C14.5 16.67 14.03 16.92 13.68 16.69L10.32 14.48C10.13 14.35 9.87 14.35 9.68 14.48L6.32 16.69C5.97 16.92 5.5 16.67 5.5 16.25V4.75Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
