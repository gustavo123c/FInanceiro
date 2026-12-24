import type { MetadataRoute } from "next";
import { ENDERECO } from "@/lib/endereco";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/entrar", "/privacidade"].map((p) => ({ url: `${ENDERECO}${p}` }));
}
