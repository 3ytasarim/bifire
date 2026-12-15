import type { MetadataRoute } from "next";
import { GUIDE_CATEGORIES } from "@/content/guide";
import { prisma } from "@/lib/db";
import { routes } from "@/lib/catalog";
import { publishedWhere } from "@/lib/queries";
import { absoluteUrl, canonicalUrl } from "@/lib/seo/site";
import { FEATURES } from "@/lib/features";
import { REGION_GROUPS } from "@/content/region-groups";
import { MODEL_PAGES } from "@/content/model-pages";
import { buildModels, modelPath } from "@/lib/models";
import { isDistrictIndexable, PROVINCES } from "@/content/service-areas";
import { localKey } from "@/lib/local-content";

export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

/**
 * Dinamik site haritası. Yalnızca aktif / yayında / indexlenebilir (noIndex=false) URL'ler girer.
 * lastModified her zaman gerçek DB updatedAt'ten gelir; statik sayfalarda ilgili içeriğin en son
 * güncellemesi kullanılır, bilinmiyorsa alan hiç yazılmaz (sahte tarih yok; deploy tarihi asla basılmaz).
 * Sabit ve bölge sayfalarında panelden düzenlenen kayıtlar (SEO sayfası, Yerel İçerik) esas alınır.
 * Panelde içerik kaydedilince revalidateSite() site haritasını da tazeler (src/lib/admin/revalidate.ts).
 * Ürün/proje/blog görselleri <image:image> olarak eklenir (Google Görseller keşfi).
 */
export default async function sitemap(): Promise<Entry[]> {
  const [categories, products, projects, posts, seoPages, modelSources, tags, localContents] = await Promise.all([
    prisma.productCategory.findMany({
      where: { active: true, noIndex: false, OR: [{ parentId: null }, { parent: { active: true } }] },
      select: { slug: true, updatedAt: true, image: true, canonicalUrl: true, _count: { select: { children: { where: { active: true } }, products: { where: { active: true } } } } },
      orderBy: { sortOrder: "asc" },
      // Tek ürünlü kategori (canonical ürün sayfası) ve başka adrese canonical verilmiş kategori girmez.
    }).then((cs) => cs.filter((c) => (!c.canonicalUrl || c.canonicalUrl.replace(/\/$/, "").endsWith(`/${c.slug}`)) && (c._count.children > 0 || c._count.products !== 1))),
    prisma.product.findMany({
      where: { active: true, noIndex: false, category: { active: true } },
      select: { slug: true, updatedAt: true, coverImage: true, category: { select: { slug: true, parent: { select: { slug: true } } } }, images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 6 } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.project.findMany({
      where: FEATURES.projects ? { active: true, noIndex: false } : { id: { in: [] } },
      select: { slug: true, updatedAt: true, coverImage: true, images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 6 } },
    }),
    prisma.blogPost.findMany({ where: { ...publishedWhere(), noIndex: false }, select: { slug: true, updatedAt: true, coverImage: true, category: true } }),
    prisma.seoPage.findMany({ select: { key: true, robotsIndex: true, updatedAt: true } }),
    // Model alt sayfaları (/urun/{ürün}/{model}) için ürünlerin teknik tabloları.
    prisma.product.findMany({
      where: { active: true, noIndex: false, category: { active: true } },
      select: { slug: true, updatedAt: true, specifications: { select: { label: true, value: true, unit: true, variant: true }, orderBy: { sortOrder: "asc" } }, options: { select: { group: true, value: true }, orderBy: { sortOrder: "asc" } } },
    }),
    // Yayında yazısı olan etiketler.
    prisma.blogTag.findMany({
      where: { posts: { some: publishedWhere() } },
      select: { slug: true, posts: { where: publishedWhere(), select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 } },
    }),
    // Panelden yazılan yerel içerik (bölge / il / model sayfaları).
    prisma.localContent.findMany({ select: { key: true, updatedAt: true } }),
  ]);

  const noindexStatic = new Set(seoPages.filter((p) => !p.robotsIndex).map((p) => p.key));
  const seoUpdated = new Map(seoPages.map((p) => [p.key, p.updatedAt]));
  const localUpdated = new Map(localContents.map((l) => [l.key, l.updatedAt]));
  /** Verilen tarihlerin en yenisi; hiçbiri yoksa undefined (alan yazılmaz). */
  const newest = (...dates: (Date | string | number | null | undefined)[]) => {
    const t = dates.filter((d) => d != null).map((d) => new Date(d!).getTime()).filter((n) => Number.isFinite(n));
    return t.length ? new Date(Math.max(...t)) : undefined;
  };
  const latest = (...groups: { updatedAt: Date }[][]) => newest(...groups.flat().map((x) => x.updatedAt));
  const local = (key: string) => localUpdated.get(key);
  const images = (...urls: (string | null | undefined)[]) => {
    const list = [...new Set(urls.filter((u): u is string => Boolean(u)))].map(absoluteUrl);
    return list.length ? { images: list } : {};
  };
  // Sabit sayfa: kendi tarihi (varsa) ile SEO kaydının panel güncellemesinin en yenisi.
  const page = (key: string, path: string, rest: Omit<Entry, "url">): Entry[] => {
    if (noindexStatic.has(key)) return [];
    const lastModified = newest(rest.lastModified, seoUpdated.get(key));
    return [{ url: canonicalUrl(path) || absoluteUrl("/"), ...rest, ...(lastModified ? { lastModified } : {}) }];
  };
  const withDate = (d: Date | undefined) => (d ? { lastModified: d } : {});

  return [
    ...page("home", "/", { lastModified: latest(products, projects, posts), changeFrequency: "weekly", priority: 1 }),
    ...page("urunler", routes.products, { lastModified: latest(products, categories), changeFrequency: "weekly", priority: 0.9 }),
    ...(FEATURES.projects ? page("projeler", routes.projects, { lastModified: latest(projects), changeFrequency: "weekly", priority: 0.8 }) : []),
    ...page("blog", routes.blog, { lastModified: latest(posts), changeFrequency: "weekly", priority: 0.7 }),
    ...GUIDE_CATEGORIES.map((c) => ({ url: canonicalUrl(routes.blogCategory(c.slug)), ...withDate(latest(posts.filter((p) => p.category === c.slug))), changeFrequency: "weekly" as const, priority: 0.6 })),
    ...page("kurumsal", routes.about, { changeFrequency: "yearly", priority: 0.5 }),
    ...page("iletisim", routes.contact, { changeFrequency: "yearly", priority: 0.5 }),
    ...page("teklif-al", routes.quote, { changeFrequency: "yearly", priority: 0.6 }),
    ...page("hizmetler", routes.services, { changeFrequency: "monthly", priority: 0.8 }),
    ...page("hizmet-ozel-olcu", routes.service("ozel-olcu-somine-tasarimi"), { changeFrequency: "monthly", priority: 0.7 }),
    ...page("hizmet-montaj", routes.service("somine-montaji"), { changeFrequency: "monthly", priority: 0.7 }),
    ...page("showroom", routes.showroom, { changeFrequency: "monthly", priority: 0.7 }),
    ...page("mekan-tasarim", routes.design, { changeFrequency: "monthly", priority: 0.7 }),
    ...page("hizmet-bolgeleri", routes.regions, { changeFrequency: "monthly", priority: 0.7 }),
    // Model sayfaları: kendi içeriği olanlar (MODEL_PAGES) kendi görseliyle, diğerleri aile teknik tablosundan.
    ...modelSources.flatMap((p) =>
      buildModels(p).map((m) => {
        const own = MODEL_PAGES[p.slug]?.[m.slug];
        return { url: canonicalUrl(modelPath(p.slug, m.slug)), lastModified: newest(p.updatedAt, local(localKey.model(p.slug, m.slug))), changeFrequency: "monthly" as const, priority: 0.6, ...(own ? { images: [absoluteUrl(own.image.url)] } : {}) };
      }),
    ),
    // Bölge grubu sayfaları (Marmara, Ege, Akdeniz, Bolu ve Düzce).
    ...REGION_GROUPS.filter((g) => !g.province).map((g) => ({ url: canonicalUrl(routes.regionGroup(g.slug)), ...withDate(newest(...g.provinces.map((il) => local(localKey.province(il))))), changeFrequency: "monthly" as const, priority: 0.65 })),
    // İl sayfaları + tüm ilçeler (İstanbul ilçeleri Admin > SEO'dan yönetilir).
    ...PROVINCES.flatMap((p) => [
      ...page(`il-${p.slug}`, routes.province(p.slug), { ...withDate(local(localKey.province(p.slug))), changeFrequency: "monthly", priority: 0.65 }),
      ...(isDistrictIndexable(p.slug) ? p.districts.flatMap((d) => page(`bolge-${d.slug}`, routes.region(p.slug, d.slug), { ...withDate(local(localKey.district(p.slug, d.slug))), changeFrequency: "monthly", priority: 0.6 })) : p.districts.map((d) => ({ url: canonicalUrl(routes.region(p.slug, d.slug)), ...withDate(local(localKey.district(p.slug, d.slug))), changeFrequency: "monthly" as const, priority: 0.55 }))),
    ]),
    ...categories.map((c) => ({ url: canonicalUrl(routes.category(c.slug)), lastModified: c.updatedAt, changeFrequency: "weekly" as const, priority: 0.8, ...images(c.image) })),
    ...products.map((p) => ({
      url: canonicalUrl(routes.product(p.slug, p.category.slug, p.category.parent?.slug)),
      lastModified: p.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...images(p.coverImage, ...p.images.map((i) => i.url)),
    })),
    ...projects.map((p) => ({
      url: canonicalUrl(routes.project(p.slug)),
      lastModified: p.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
      ...images(p.coverImage, ...p.images.map((i) => i.url)),
    })),
    ...tags.map((t) => ({ url: canonicalUrl(routes.blogTag(t.slug)), ...withDate(latest(t.posts)), changeFrequency: "weekly" as const, priority: 0.4 })),
    ...posts.map((p) => ({ url: canonicalUrl(routes.post(p.slug)), lastModified: p.updatedAt, changeFrequency: "monthly" as const, priority: 0.6, ...images(p.coverImage) })),
  ];
}
