import "server-only";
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

/**
 * Sitenin indexlenebilir sayfalarının TEK listesi.
 * Hem site haritası (app/sitemap.ts) hem de SEO paneli dışa aktarım ucu (/api/v1/seo/export/pages) bunu kullanır;
 * böylece panelin gördüğü envanter site haritasıyla birebir aynıdır.
 * Yalnızca aktif / yayında / indexlenebilir (noIndex=false) URL'ler girer. lastModified her zaman gerçek DB updatedAt'ten
 * gelir; statik sayfalarda ilgili içeriğin en son güncellemesi kullanılır, bilinmiyorsa alan yazılmaz (sahte tarih yok).
 */

export type SitePageType =
  | "HOME"
  | "CATEGORY"
  | "PRODUCT"
  | "MODEL"
  | "GUIDE"
  | "GUIDE_HUB"
  | "TAG"
  | "PROVINCE"
  | "DISTRICT"
  | "SERVICE"
  | "STATIC"
  | "OTHER";

type Entry = MetadataRoute.Sitemap[number];

export type SitePage = Entry & {
  type: SitePageType;
  title?: string | null;
  guideNo?: number | null;
  category?: string | null;
  publishedAt?: Date | null;
};

export async function collectSitePages(): Promise<SitePage[]> {
  const [categories, products, projects, posts, seoPages, modelSources, tags] = await Promise.all([
    prisma.productCategory
      .findMany({
        where: { active: true, noIndex: false, OR: [{ parentId: null }, { parent: { active: true } }] },
        select: { slug: true, name: true, updatedAt: true, image: true, canonicalUrl: true, parent: { select: { name: true } }, _count: { select: { children: { where: { active: true } }, products: { where: { active: true } } } } },
        orderBy: { sortOrder: "asc" },
        // Tek ürünlü kategori (canonical ürün sayfası) ve başka adrese canonical verilmiş kategori girmez.
      })
      .then((cs) => cs.filter((c) => (!c.canonicalUrl || c.canonicalUrl.replace(/\/$/, "").endsWith(`/${c.slug}`)) && (c._count.children > 0 || c._count.products !== 1))),
    prisma.product.findMany({
      where: { active: true, noIndex: false, category: { active: true } },
      select: { slug: true, name: true, updatedAt: true, coverImage: true, category: { select: { slug: true, name: true, parent: { select: { slug: true } } } }, images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 6 } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.project.findMany({
      where: FEATURES.projects ? { active: true, noIndex: false } : { id: { in: [] } },
      select: { slug: true, updatedAt: true, coverImage: true, images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 6 } },
    }),
    prisma.blogPost.findMany({ where: { ...publishedWhere(), noIndex: false }, select: { slug: true, title: true, guideNo: true, category: true, publishedAt: true, updatedAt: true, coverImage: true } }),
    prisma.seoPage.findMany({ select: { key: true, robotsIndex: true } }),
    // Model alt sayfaları (/urun/{ürün}/{model}) için ürünlerin teknik tabloları.
    prisma.product.findMany({
      where: { active: true, noIndex: false, category: { active: true } },
      select: { slug: true, name: true, updatedAt: true, specifications: { select: { label: true, value: true, unit: true, variant: true }, orderBy: { sortOrder: "asc" } }, options: { select: { group: true, value: true }, orderBy: { sortOrder: "asc" } } },
    }),
    // Yayında yazısı olan etiketler.
    prisma.blogTag.findMany({ where: { posts: { some: publishedWhere() } }, select: { slug: true, name: true } }),
  ]);

  const noindexStatic = new Set(seoPages.filter((p) => !p.robotsIndex).map((p) => p.key));
  const latest = (...groups: { updatedAt: Date }[][]) => {
    const t = groups.flat().map((x) => x.updatedAt.getTime());
    return t.length ? new Date(Math.max(...t)) : undefined;
  };
  const images = (...urls: (string | null | undefined)[]) => {
    const list = [...new Set(urls.filter((u): u is string => Boolean(u)))].map(absoluteUrl);
    return list.length ? { images: list } : {};
  };
  const page = (key: string, path: string, type: SitePageType, title: string, rest: Omit<Entry, "url">): SitePage[] =>
    noindexStatic.has(key) ? [] : [{ url: canonicalUrl(path) || absoluteUrl("/"), type, title, ...rest }];
  const guideCategoryName = (slug: string | null) => GUIDE_CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;

  return [
    ...page("home", "/", "HOME", "Ana sayfa", { lastModified: latest(products, projects, posts), changeFrequency: "weekly", priority: 1 }),
    ...page("urunler", routes.products, "CATEGORY", "Ürünler", { lastModified: latest(products, categories), changeFrequency: "weekly", priority: 0.9 }),
    ...(FEATURES.projects ? page("projeler", routes.projects, "STATIC", "Projeler", { lastModified: latest(projects), changeFrequency: "weekly", priority: 0.8 }) : []),
    ...page("blog", routes.blog, "GUIDE_HUB", "Şömine Rehberi", { lastModified: latest(posts), changeFrequency: "weekly", priority: 0.7 }),
    ...GUIDE_CATEGORIES.map((c): SitePage => ({ url: canonicalUrl(routes.blogCategory(c.slug)), type: "GUIDE_HUB", title: c.name, category: c.name, lastModified: latest(posts), changeFrequency: "weekly", priority: 0.6 })),
    ...page("kurumsal", routes.about, "STATIC", "Kurumsal", { changeFrequency: "yearly", priority: 0.5 }),
    ...page("iletisim", routes.contact, "STATIC", "İletişim", { changeFrequency: "yearly", priority: 0.5 }),
    ...page("teklif-al", routes.quote, "STATIC", "Teklif al", { changeFrequency: "yearly", priority: 0.6 }),
    ...page("hizmetler", routes.services, "SERVICE", "Hizmetler", { changeFrequency: "monthly", priority: 0.8 }),
    ...page("hizmet-ozel-olcu", routes.service("ozel-olcu-somine-tasarimi"), "SERVICE", "Özel ölçü şömine tasarımı", { changeFrequency: "monthly", priority: 0.7 }),
    ...page("hizmet-montaj", routes.service("somine-montaji"), "SERVICE", "Şömine montajı", { changeFrequency: "monthly", priority: 0.7 }),
    ...page("showroom", routes.showroom, "STATIC", "Fabrika showroom", { changeFrequency: "monthly", priority: 0.7 }),
    ...page("mekan-tasarim", routes.design, "SERVICE", "Mekânınıza özel tasarım", { changeFrequency: "monthly", priority: 0.7 }),
    ...page("hizmet-bolgeleri", routes.regions, "PROVINCE", "Hizmet bölgeleri", { changeFrequency: "monthly", priority: 0.7 }),
    // Model sayfaları: kendi içeriği olanlar (MODEL_PAGES) kendi görseliyle, diğerleri aile teknik tablosundan.
    ...modelSources.flatMap((p) =>
      buildModels(p).map((m): SitePage => {
        const own = MODEL_PAGES[p.slug]?.[m.slug];
        return { url: canonicalUrl(modelPath(p.slug, m.slug)), type: "MODEL", title: `${p.name} · ${m.slug.toUpperCase()}`, category: p.name, lastModified: p.updatedAt, changeFrequency: "monthly", priority: 0.6, ...(own ? { images: [absoluteUrl(own.image.url)] } : {}) };
      }),
    ),
    // Bölge grubu sayfaları (Marmara, Ege, Akdeniz, Bolu ve Düzce).
    ...REGION_GROUPS.filter((g) => !g.province).map((g): SitePage => ({ url: canonicalUrl(routes.regionGroup(g.slug)), type: "PROVINCE", title: g.title, changeFrequency: "monthly", priority: 0.65 })),
    // İl sayfaları + tüm ilçeler (İstanbul ilçeleri Admin > SEO'dan yönetilir).
    ...PROVINCES.flatMap((p) => [
      ...page(`il-${p.slug}`, routes.province(p.slug), "PROVINCE", p.name, { changeFrequency: "monthly", priority: 0.65 }),
      ...(isDistrictIndexable(p.slug)
        ? p.districts.flatMap((d) => page(`bolge-${d.slug}`, routes.region(p.slug, d.slug), "DISTRICT", `${d.name} (${p.name})`, { changeFrequency: "monthly", priority: 0.6 }))
        : p.districts.map((d): SitePage => ({ url: canonicalUrl(routes.region(p.slug, d.slug)), type: "DISTRICT", title: `${d.name} (${p.name})`, changeFrequency: "monthly", priority: 0.55 }))),
    ]),
    ...categories.map((c): SitePage => ({ url: canonicalUrl(routes.category(c.slug)), type: "CATEGORY", title: c.name, category: c.parent?.name ?? null, lastModified: c.updatedAt, changeFrequency: "weekly", priority: 0.8, ...images(c.image) })),
    ...products.map((p): SitePage => ({
      url: canonicalUrl(routes.product(p.slug, p.category.slug, p.category.parent?.slug)),
      type: "PRODUCT",
      title: p.name,
      category: p.category.name,
      lastModified: p.updatedAt,
      changeFrequency: "monthly",
      priority: 0.7,
      ...images(p.coverImage, ...p.images.map((i) => i.url)),
    })),
    ...projects.map((p): SitePage => ({
      url: canonicalUrl(routes.project(p.slug)),
      type: "OTHER",
      lastModified: p.updatedAt,
      changeFrequency: "monthly",
      priority: 0.6,
      ...images(p.coverImage, ...p.images.map((i) => i.url)),
    })),
    ...tags.map((t): SitePage => ({ url: canonicalUrl(routes.blogTag(t.slug)), type: "TAG", title: t.name, changeFrequency: "weekly", priority: 0.4 })),
    ...posts.map((p): SitePage => ({
      url: canonicalUrl(routes.post(p.slug)),
      type: "GUIDE",
      title: p.title,
      guideNo: p.guideNo,
      category: guideCategoryName(p.category),
      publishedAt: p.publishedAt,
      lastModified: p.updatedAt,
      changeFrequency: "monthly",
      priority: 0.6,
      ...images(p.coverImage),
    })),
  ];
}

/** Site haritası girdisi: yalnız standart alanlar (ek bilgiler XML'e girmez). */
export function toSitemapEntry(p: SitePage): Entry {
  const { url, lastModified, changeFrequency, priority, images: imgs, alternates, videos } = p;
  return { url, lastModified, changeFrequency, priority, ...(imgs ? { images: imgs } : {}), ...(alternates ? { alternates } : {}), ...(videos ? { videos } : {}) };
}

/**
 * Rehber numarası olan ama henüz yayında olmayan yazılar (taslak veya ileri tarihli).
 * SEO panelindeki içerik takviminin "Yazıldı" halkasıdır; site haritasına girmez.
 */
export async function collectGuideDrafts() {
  const now = new Date();
  const rows = await prisma.blogPost.findMany({
    where: { guideNo: { not: null }, OR: [{ published: false }, { publishedAt: { gt: now } }] },
    select: { slug: true, title: true, guideNo: true, category: true, published: true, publishedAt: true, updatedAt: true },
    orderBy: { guideNo: "asc" },
  });
  return rows.map((p) => ({
    url: canonicalUrl(routes.post(p.slug)),
    title: p.title,
    guideNo: p.guideNo,
    category: GUIDE_CATEGORIES.find((c) => c.slug === p.category)?.name ?? p.category,
    /** Yayın tarihi ileride ise planlanmış yayın zamanı. */
    scheduledAt: p.published && p.publishedAt && p.publishedAt > now ? p.publishedAt : null,
    updatedAt: p.updatedAt,
  }));
}
