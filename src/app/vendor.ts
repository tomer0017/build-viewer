/**
 * Engine files the browser loads by address. They are copied from the installed
 * packages (scripts/vendor.mjs) and served by us: nothing comes from a CDN, and
 * the version in the path keeps an update from mixing with a cached older file.
 */
const base = new URL(`${import.meta.env.BASE_URL}vendor/`, globalThis.location?.href ?? 'http://localhost/').href;
export const VENDOR = {
  webIfc: `${base}web-ifc-${__ENGINES__.webIfc}/`,
  pdfjs: `${base}pdfjs-${__ENGINES__.pdfjs}/`,
} as const;
