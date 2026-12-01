import type { MetadataRoute } from "next"
import { brand } from "@/lib/brand"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name,
    short_name: brand.shortName,
    description: brand.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    theme_color: brand.themeColor,
    background_color: "#0a0a0a",
    icons: [
      { src: brand.icons.icon192, sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: brand.icons.icon512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: brand.icons.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: brand.icons.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  }
}
