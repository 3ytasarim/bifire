import type { MetadataRoute } from "next";
import { collectSitePages, toSitemapEntry } from "@/lib/seo/site-pages";

export const revalidate = 3600;

/**
 * Dinamik site haritası. Liste `lib/seo/site-pages.ts` içinde tek yerde üretilir (SEO paneli dışa aktarımı da aynı
 * listeyi kullanır). Yalnızca aktif / yayında / indexlenebilir URL'ler girer; lastModified gerçek DB tarihidir.
 * Ürün/proje/blog görselleri <image:image> olarak eklenir (Google Görseller keşfi).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return (await collectSitePages()).map(toSitemapEntry);
}
