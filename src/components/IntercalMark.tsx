export function IntercalMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="8" width="22" height="24" rx="6" fill="#2563EB" />
      <rect x="15" y="6" width="22" height="24" rx="6" fill="#1E293B" />
      <path d="M8 16h12" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 14h12" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="11" cy="22" r="1.6" fill="white" />
      <circle cx="16" cy="22" r="1.6" fill="#BFDBFE" />
      <circle cx="24" cy="21" r="1.6" fill="white" />
      <circle cx="29" cy="21" r="1.6" fill="#CBD5E1" />
      <path
        d="M17.5 28.5c2.4 1.8 5.6 1.8 8 0"
        stroke="#93C5FD"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
