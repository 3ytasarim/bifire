import "server-only";
import { cache } from "react";
import { CATEGORY_LINKS, GUIDE_LINKS, PAGE_LINKS, RARE_GUIDES } from "@/content/internal-links";
import { routes } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { linkHtml, linkParagraphs, type LinkEntry, type LinkOptions, type TextPart } from "@/lib/link-engine";
import { getNavCategories, publishedWhere } from "@/lib/queries";

/** Sözlüğün yayındaki hali: yayından kalkan yazı/kategori düşer, tek ürünlü kategori ürün (canonical) adresine gider. */
const getLinkEntries = cache(async (): Promise<LinkEntry[]> => {
  const [posts, categories] = await Promise.all([prisma.blogPost.findMany({ where: publishedWhere(), select: { slug: true } }), getNavCategories()]);
  const live = new Set(posts.map((p) => p.slug));
  const hrefs = new Map(categories.flatMap((c) => [[c.slug, c.href] as const, ...c.children.map((ch) => [ch.slug, ch.href] as const)]));
  const rare = new Set(RARE_GUIDES);
  return [
    ...Object.entries(GUIDE_LINKS).flatMap(([slug, phrases]) => (live.has(slug) ? phrases.map((phrase) => ({ phrase, href: routes.post(slug), kind: "guide" as const, rare: rare.has(slug) })) : [])),
    ...Object.entries(CATEGORY_LINKS).flatMap(([slug, phrases]) => (hrefs.has(slug) ? phrases.map((phrase) => ({ phrase, href: hrefs.get(slug)!, kind: "category" as const })) : [])),
    ...Object.entries(PAGE_LINKS).flatMap(([href, phrases]) => phrases.map((phrase) => ({ phrase, href, kind: "page" as const }))),
  ];
});

/** Zengin metne (yazı, kategori, ürün, hizmet) iç bağlantı ekler; sözlük okunamazsa metin olduğu gibi kalır. */
export async function withInternalLinks(html: string | null | undefined, opts: LinkOptions): Promise<string> {
  if (!html) return "";
  try {
    return linkHtml(html, await getLinkEntries(), opts);
  } catch (e) {
    console.error("[internal-links] eklenemedi:", opts.self[0], e instanceof Error ? e.message : e);
    return html;
  }
}

/** Bölge sayfası bölümleri: paragraflar bağlantılı parçalara ayrılır (bölüm → paragraf → parçalar). */
export async function linkSections(sections: { paras: string[] }[], opts: LinkOptions): Promise<TextPart[][][]> {
  const blocks = sections.flatMap((s, section) => s.paras.map((text) => ({ text, section })));
  const parts = await getLinkEntries()
    .then((entries) => linkParagraphs(blocks, entries, opts))
    .catch(() => blocks.map((b): TextPart[] => [b.text]));
  return sections.map((_, i) => parts.filter((__, n) => blocks[n]!.section === i));
}
