"use client";

import React from "react";

export default function TerraVivaLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`select-none ${compact ? "w-[205px]" : "w-[300px] sm:w-[320px]"}`}>
      <svg
        viewBox="0 0 360 154"
        className="w-full h-auto drop-shadow-[0_10px_24px_rgba(0,0,0,0.62)]"
        aria-label="Terra Viva Open World Sandbox"
      >
        <defs>
          <linearGradient id="tvPeakSnow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fff7ea" />
            <stop offset="55%" stopColor="#e6d3b3" />
            <stop offset="100%" stopColor="#b08b63" />
          </linearGradient>
          <linearGradient id="tvPeakShade" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6a4d35" />
            <stop offset="100%" stopColor="#3c2a1b" />
          </linearGradient>
          <linearGradient id="tvWoodBanner" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#6b4a30" />
            <stop offset="48%" stopColor="#4f3521" />
            <stop offset="100%" stopColor="#322013" />
          </linearGradient>
          <linearGradient id="tvTextCream" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fffbf0" />
            <stop offset="58%" stopColor="#efe0c2" />
            <stop offset="100%" stopColor="#d3b489" />
          </linearGradient>
          <linearGradient id="tvRibbon" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#46311f" />
            <stop offset="100%" stopColor="#26190f" />
          </linearGradient>
        </defs>

        {/* Distant mountain peaks */}
        <path
          d="M116 68 L149 27 L180 68 Z"
          fill="url(#tvPeakShade)"
          stroke="#2c1e14"
          strokeWidth="2"
        />
        <path
          d="M181 68 L215 26 L248 68 Z"
          fill="url(#tvPeakShade)"
          stroke="#2c1e14"
          strokeWidth="2"
        />

        {/* Hero center peak */}
        <path
          d="M135 70 L180 6 L225 70 Z"
          fill="url(#tvPeakSnow)"
          stroke="#2c1e14"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M180 6 L225 70 L194 70 L182 40 L171 54 L163 44 Z"
          fill="url(#tvPeakShade)"
          opacity="0.82"
        />

        {/* Pine silhouettes framing peak */}
        <g fill="#2b4528" stroke="#182716" strokeWidth="1.2">
          <path d="M98 70 L106 47 L114 70 Z" />
          <path d="M110 70 L120 40 L130 70 Z" />
          <path d="M122 70 L131 50 L140 70 Z" />
          <path d="M222 70 L231 50 L240 70 Z" />
          <path d="M234 70 L244 41 L254 70 Z" />
          <path d="M248 70 L256 48 L264 70 Z" />
        </g>

        {/* Carved wooden outer shield backing */}
        <path
          d="M22 65 Q180 54 338 65 L348 106 Q180 116 12 106 Z"
          fill="url(#tvWoodBanner)"
          stroke="#1f140c"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {/* Inner bronze trim */}
        <path
          d="M28 70 Q180 60 332 70 L340 101 Q180 110 20 101 Z"
          fill="none"
          stroke="#a98357"
          strokeWidth="1.5"
          opacity="0.7"
        />

        {/* Embossed TERRA VIVA title */}
        <text
          x="180"
          y="97"
          textAnchor="middle"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontWeight="800"
          fontSize="43"
          letterSpacing="1.6"
          fill="#24150a"
          stroke="#24150a"
          strokeWidth="6"
          strokeLinejoin="round"
        >
          TERRA VIVA
        </text>
        <text
          x="180"
          y="97"
          textAnchor="middle"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontWeight="800"
          fontSize="43"
          letterSpacing="1.6"
          fill="url(#tvTextCream)"
        >
          TERRA VIVA
        </text>

        {/* Ribbon banner */}
        <path
          d="M52 105 L308 105 L298 131 L62 131 Z"
          fill="url(#tvRibbon)"
          stroke="#18100a"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M59 109 L301 109 L294 127 L66 127 Z"
          fill="none"
          stroke="#9c7b52"
          strokeWidth="1.2"
          opacity="0.65"
        />
        <text
          x="180"
          y="123"
          textAnchor="middle"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="700"
          fontSize="13.5"
          letterSpacing="2.6"
          fill="#f2e4ca"
        >
          OPEN WORLD SANDBOX
        </text>

        {/* Small accent rivets */}
        <circle cx="34" cy="85" r="2.6" fill="#d0ad7b" />
        <circle cx="326" cy="85" r="2.6" fill="#d0ad7b" />
      </svg>

      {!compact && (
        <div className="mt-1 text-center text-[11px] sm:text-xs font-semibold tracking-[0.22em] text-[#f4ebd8]/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
          CONSTRUYE SIN LÍMITES
        </div>
      )}
    </div>
  );
}
