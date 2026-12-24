import type { MetadataRoute } from "next";
import { ENDERECO } from "@/lib/endereco";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/$", "/entrar", "/privacidade", "/inicio/", "/_next/"], disallow: "/" }, sitemap: `${ENDERECO}/sitemap.xml` };
}
