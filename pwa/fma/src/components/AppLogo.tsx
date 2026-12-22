import { useId } from 'react';

interface AppLogoProps {
  size?: number;
}

export function AppLogo({ size = 40 }: AppLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `lma-bg-${uid}`;
  const darkId = `lma-dark-${uid}`;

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
        filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.18))',
      }}
      aria-label="Logo Logistic & Management App"
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE066" />
          <stop offset="52%" stopColor="#F2B400" />
          <stop offset="100%" stopColor="#D49400" />
        </linearGradient>
        <linearGradient id={darkId} x1="18" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#283840" />
          <stop offset="100%" stopColor="#131C20" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgId})`} />
      <rect x="4" y="4" width="56" height="56" rx="14" stroke="#FFF4C2" strokeOpacity="0.55" strokeWidth="1.5" />

      <rect x="11" y="11" width="42" height="42" rx="11" fill={`url(#${darkId})`} />

      <path d="M32 17L44.5 24.2L32 31.4L19.5 24.2L32 17Z" fill="#FFE066" />
      <path d="M19.5 24.2L32 31.4V46L19.5 38.8V24.2Z" fill="#F2B400" />
      <path d="M44.5 24.2L32 31.4V46L44.5 38.8V24.2Z" fill="#C98900" />
      <path d="M26 20.5L38.5 27.7" stroke="#131C20" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M32 31.4V46" stroke="#131C20" strokeWidth="1.6" />
    </svg>
  );
}
