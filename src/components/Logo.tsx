/** An I-beam seen in three dimensions: the one shape everyone on a steel site knows. */
export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <rect width="48" height="48" rx="7" fill="#12355B" />
      <path d="M27 10h8l5-4H18z" fill="#F26A1B" />
      <path d="M8 10h25v7h-8.5v15H33v7H8v-7h8.5V17H8z" fill="#fff" />
      <path d="M33 10l7-4v7l-7 4zM33 32l7-4v7l-7 4z" fill="#F26A1B" />
      <path d="M24.500 17l4.500-2.600h3L33 17zM24.500 17v15l4-2.300V17z" fill="#9DB4CC" />
    </svg>
  );
}

export function Logo() {
  return <span className="logo" translate="no"><LogoMark /><span className="logo-name" dir="ltr">BuildArtLab</span></span>;
}
