// Marchi di recensioni e social, in SVG: niente immagini da scaricare.
import React from "react";

// Google logo (multicolor "G") recreated as a vector SVG: no image to
// download, and the button text stays real HTML (translatable), not pixels
// baked into a graphic.
export function GoogleGIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

// TripAdvisor icon (green eyes/binoculars, inspired by the "Ollie" owl),
// recreated in SVG with the brand's official green (#00AF87).
export function TripAdvisorIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#00AF87" d="M12 8.3c-1.7-1.6-4.2-2.2-6.6-1.6C6.5 5.8 8 5.3 9.7 5.3h4.6c1.7 0 3.2.5 4.3 1.4-2.4-.6-4.9 0-6.6 1.6z" />
      <circle cx="12" cy="13" r="10.2" fill="none" stroke="#00AF87" strokeWidth="1.6" />
      <circle cx="6.8" cy="13" r="4" fill="#fff" stroke="#00AF87" strokeWidth="1.4" />
      <circle cx="17.2" cy="13" r="4" fill="#fff" stroke="#00AF87" strokeWidth="1.4" />
      <circle cx="6.8" cy="13" r="1.5" fill="#00AF87" />
      <circle cx="17.2" cy="13" r="1.5" fill="#00AF87" />
    </svg>
  );
}

// Instagram icon (camera glyph + the brand's official gradient), recreated
// as a vector SVG.
export function InstagramIcon({ size = 18 }) {
  const gradId = "mdp-ig-grad";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <radialGradient id={gradId} cx="30%" cy="107%" r="150%">
          <stop offset="0%" stopColor="#fdf497" />
          <stop offset="5%" stopColor="#fdf497" />
          <stop offset="45%" stopColor="#fd5949" />
          <stop offset="60%" stopColor="#d6249f" />
          <stop offset="90%" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill={`url(#${gradId})`} />
      <rect x="6.5" y="6.5" width="11" height="11" rx="3.2" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.4" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="16.4" cy="7.6" r="1" fill="#fff" />
    </svg>
  );
}

// Facebook icon (white "f" on the brand's official blue circle).
export function FacebookIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path fill="#fff" d="M13.5 21v-7.2h2.4l.36-2.8h-2.76V9.1c0-.81.22-1.36 1.39-1.36h1.48V5.23A20 20 0 0 0 13.9 5.1c-1.98 0-3.34 1.21-3.34 3.43v1.47H8.1v2.8h2.46V21h2.94z" />
    </svg>
  );
}
