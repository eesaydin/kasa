/**
 * Store branding.
 *
 * The repository ships with a neutral default brand in `public/brand/`.
 * Assets are always requested from the same origin under `/brand/`. When
 * `BRAND_ASSETS_URL` is set, `next.config.mjs` proxies `/brand/*` to that
 * location, so a deployment can serve its own logo and icons without CORS.
 *
 * Expected files: logo.png, icon-192.png, icon-512.png, apple-touch-icon.png,
 * favicon-16.png, favicon-32.png, favicon.ico
 */

const asset = (file: string) => `/brand/${file}`

export const brand = {
  name: process.env.NEXT_PUBLIC_STORE_NAME || "KASA",
  shortName: process.env.NEXT_PUBLIC_STORE_SHORT_NAME || "KASA",
  description: "Stok ve Satış Yönetim Sistemi",
  themeColor: "#10b981",
  logo: asset("logo.png"),
  icons: {
    favicon: asset("favicon.ico"),
    favicon16: asset("favicon-16.png"),
    favicon32: asset("favicon-32.png"),
    appleTouch: asset("apple-touch-icon.png"),
    icon192: asset("icon-192.png"),
    icon512: asset("icon-512.png"),
  },
} as const
