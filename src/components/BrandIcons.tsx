import React from 'react';

export interface BrandIconProps {
  size?: number;
  className?: string;
  label?: string;
}

/**
 * Signature InnerAnimalMedia prismatic P-prime emblem (`p-prime-spectrum`).
 */
export function PPrimeSpectrumIcon({
  size = 28,
  className = '',
  label = 'InnerAnimalMedia',
}: BrandIconProps) {
  return (
    <svg
      className={`p-prime-spectrum ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id="p-prime-spectrum-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="38%" stopColor="#818CF8" />
          <stop offset="72%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="p-prime-spectrum-stroke" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.9" />
          <stop offset="50%" stopColor="#C084FC" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="9"
        fill="#0B101B"
        stroke="url(#p-prime-spectrum-stroke)"
        strokeWidth="1.6"
      />
      {/* Stylized P */}
      <path
        d="M11 26V10H18.2C21.3 10 23.4 11.9 23.4 14.8C23.4 17.7 21.3 19.6 18.2 19.6H14.2V26H11Z"
        fill="url(#p-prime-spectrum-grad)"
      />
      <rect x="14.2" y="13" width="3.8" height="3.6" rx="1.6" fill="#0B101B" />
      {/* Prime (′) accent */}
      <path
        d="M25.8 8.8L23.9 14.2"
        stroke="url(#p-prime-spectrum-grad)"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * High-voltage electric P-prime emblem (`p-prime-electric`) for Robo World.
 */
export function PPrimeElectricIcon({
  size = 24,
  className = '',
  label = 'Robo World',
}: BrandIconProps) {
  return (
    <svg
      className={`p-prime-electric ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <defs>
        <linearGradient id="p-prime-electric-grad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7.5"
        fill="rgba(12, 24, 38, 0.92)"
        stroke="url(#p-prime-electric-grad)"
        strokeWidth="1.5"
      />
      <path
        d="M9.5 23V9H15.8C18.5 9 20.3 10.7 20.3 13.2C20.3 15.7 18.5 17.4 15.8 17.4H12.4V23H9.5Z"
        fill="url(#p-prime-electric-grad)"
      />
      <rect x="12.4" y="11.6" width="3.2" height="3.1" rx="1.4" fill="#0C1826" />
      {/* Electric prime spark */}
      <path
        d="M23.5 8L20.8 13H23.2L21.3 17.5"
        stroke="#7DD3FC"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Active Co-Processor emblem (`copro-trigger-active`) for AgentSam Assistant.
 */
export function CoproTriggerActiveIcon({
  size = 22,
  className = '',
  label,
}: BrandIconProps) {
  return (
    <svg
      className={`copro-trigger-active ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <circle
        cx="14"
        cy="14"
        r="11.5"
        fill="#0F172A"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeOpacity="0.85"
      />
      <circle
        cx="14"
        cy="14"
        r="8.2"
        stroke="#F5D76E"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
        strokeOpacity="0.72"
      />
      <path
        d="M14 6.8L15.65 12.35L21.2 14L15.65 15.65L14 21.2L12.35 15.65L6.8 14L12.35 12.35L14 6.8Z"
        fill="#38BDF8"
        stroke="#E0F2FE"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GearIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="2.8" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M10 2.6V4.6M10 15.4V17.4M2.6 10H4.6M15.4 10H17.4M4.8 4.8L6.2 6.2M13.8 13.8L15.2 15.2M15.2 4.8L13.8 6.2M6.2 13.8L4.8 15.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MinimizeDashIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.5 10H15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
