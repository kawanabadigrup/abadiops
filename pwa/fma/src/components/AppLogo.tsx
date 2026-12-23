import { useId } from 'react';

interface AppLogoProps {
  size?: number;
}

export function AppLogo({ size = 40 }: AppLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `lma-bg-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        display: 'block',
        flexShrink: 0,
        filter: 'drop-shadow(0 4px 10px rgba(11, 31, 58, 0.18))',
      }}
      aria-label="Logo Logistic & Management App"
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EBF1F7" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgId})`} />
      <rect x="3" y="3" width="58" height="58" rx="15" stroke="#D8E2EE" strokeWidth="1.5" />

      {/* Warehouse hexagon arch matching LMA logo */}
      <path
        d="M32 12L51 23V43H43V31L32 24.6L21 31V43H13V23L32 12Z"
        stroke="#0F294A"
        strokeWidth="3.2"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Isometric box inside warehouse */}
      <path
        d="M32 24.6L43 31V43.4L32 49.8L21 43.4V31L32 24.6Z"
        fill="#FFFFFF"
        stroke="#0F294A"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M21 31L32 37.4L43 31" stroke="#0F294A" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M32 37.4V49.8" stroke="#0F294A" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M26.5 27.8L37.5 34.2" stroke="#0F294A" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M26.5 34.2V40.2" stroke="#0F294A" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
