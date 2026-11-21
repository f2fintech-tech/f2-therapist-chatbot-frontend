import React from "react";

export function getBankSvg(lenderName: string, size = 32): React.ReactNode | null {
  const clean = (lenderName || "").toLowerCase();

  // HDFC Bank logo (iconic red outer square brackets with central blue bar)
  if (clean.includes("hdfc")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#004c8f" />
        <path d="M 20 20 H 42 V 34 H 34 V 42 H 20 Z" fill="#ed232a" />
        <path d="M 80 20 H 58 V 34 H 66 V 42 H 80 Z" fill="#ed232a" />
        <path d="M 20 80 H 42 V 66 H 34 V 58 H 20 Z" fill="#ed232a" />
        <path d="M 80 80 H 58 V 66 H 66 V 58 H 80 Z" fill="#ed232a" />
        <rect x="42" y="34" width="16" height="32" fill="#ffffff" />
      </svg>
    );
  }

  // SBI logo (iconic blue circle with keyhole notch at bottom)
  if (clean.includes("sbi") || clean.includes("state bank")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="#280071" />
        <circle cx="50" cy="50" r="44" fill="#00a5df" />
        <circle cx="50" cy="46" r="16" fill="#ffffff" />
        <rect x="45" y="46" width="10" height="34" fill="#ffffff" />
      </svg>
    );
  }

  // ICICI Bank logo (orange circular arc with bold styling)
  if (clean.includes("icici")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#f37e20" />
        <circle cx="50" cy="50" r="32" stroke="#ffffff" strokeWidth="8" strokeDasharray="150 40" />
        <circle cx="50" cy="50" r="14" fill="#a41e34" />
      </svg>
    );
  }

  // Axis Bank logo (burgundy inverted angle / inverted A chevron)
  if (clean.includes("axis")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#97144d" />
        <path d="M 50 18 L 82 78 H 64 L 50 50 L 36 78 H 18 Z" fill="#ffffff" />
      </svg>
    );
  }

  // Kotak Mahindra Bank logo (red badge with infinity-style curves)
  if (clean.includes("kotak")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#ed1c24" />
        <path d="M 30 50 C 30 38 42 38 50 50 C 58 62 70 62 70 50 C 70 38 58 38 50 50 C 42 62 30 62 30 50 Z" stroke="#ffffff" strokeWidth="8" fill="none" />
      </svg>
    );
  }

  // Bajaj Finserv logo (royal blue badge with BF mark)
  if (clean.includes("bajaj")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#00559f" />
        <circle cx="50" cy="50" r="34" stroke="#ffffff" strokeWidth="7" fill="none" />
        <text x="50" y="60" textAnchor="middle" fill="#ffffff" fontSize="30" fontWeight="900" fontFamily="sans-serif">B</text>
      </svg>
    );
  }

  // Bank of Baroda logo (bright vermillion-orange badge)
  if (clean.includes("baroda") || clean.includes("bob")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#f26522" />
        <circle cx="45" cy="50" r="26" stroke="#ffffff" strokeWidth="7" fill="none" />
        <circle cx="55" cy="50" r="26" stroke="#ffffff" strokeWidth="7" fill="none" />
      </svg>
    );
  }

  // Punjab National Bank (PNB) logo (rich maroon/crimson)
  if (clean.includes("punjab") || clean.includes("pnb")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#a20034" />
        <circle cx="50" cy="50" r="30" fill="#fdb913" />
        <circle cx="50" cy="50" r="16" fill="#a20034" />
      </svg>
    );
  }

  // Tata Capital
  if (clean.includes("tata")) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="14" fill="#00509d" />
        <text x="50" y="62" textAnchor="middle" fill="#ffffff" fontSize="36" fontWeight="900" fontFamily="sans-serif">TATA</text>
      </svg>
    );
  }

  return null;
}
