/** Asset loading is local; only Vite's development preamble and HMR need extra permissions. */
export function getContentSecurityPolicy(development: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' billu-asset: data:",
    "media-src 'self' billu-asset:",
    `connect-src 'self' billu-asset:${development ? ' ws://127.0.0.1:5173 ws://localhost:5173' : ''}`,
    "font-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
}
