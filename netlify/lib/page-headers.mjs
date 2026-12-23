// Headers for the pages made by functions (/homes/, /fl, /reviews/): netlify.toml's [[headers]] only cover plain files.
// No other site may show an iToured page inside a frame (a way to trick visitors into clicking things).
export const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "frame-ancestors 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};
