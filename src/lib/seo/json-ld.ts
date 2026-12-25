import "server-only";
import { PROVINCE_NAMES } from "@/content/service-areas/names";
import type { SiteSettings } from "@/lib/settings";
import { parseHours } from "@/lib/hours";
import { intlPhone, socialLinks } from "@/lib/settings";
import type { ImageMeta } from "./image-meta";
import { absoluteUrl, BRAND_NAME, canonicalUrl, getSiteUrl, SITE_LANG, SITE_NAME } from "./site";

/**
 * Site genelinde birbirine @id ile bağlı JSON-LD grafiği:
 *   Organization (#organization) ← WebSite (#website).publisher
 *   WebSite ← WebPage.isPartOf;  WebPage → BreadcrumbList (#breadcrumb), primaryImage (#primaryimage), mainEntity
 *   Product.brand/manufacturer → Organization;  BlogPosting.publisher → Organization
 * Organization ve WebSite TEK yerde (public layout) tanımlanır; sayfalar yalnızca {"@id"} ile referans verir.
 * Gerçek veri yoksa alan hiç yazılmaz: sahte fiyat, stok, puan, yorum ÜRETİLMEZ.
 */

type Node = Record<string, unknown>;

export const ids = {
  organization: () => `${getSiteUrl()}/#organization`,
  website: () => `${getSiteUrl()}/#website`,
  logo: () => `${getSiteUrl()}/#logo`,
  webpage: (path: string) => `${canonicalUrl(path)}#webpage`,
  breadcrumb: (path: string) => `${canonicalUrl(path)}#breadcrumb`,
  primaryImage: (path: string) => `${canonicalUrl(path)}#primaryimage`,
  product: (path: string) => `${canonicalUrl(path)}#product`,
  article: (path: string) => `${canonicalUrl(path)}#article`,
};

export function graph(...nodes: (Node | null | undefined | false)[]): Node {
  return { "@context": "https://schema.org", "@graph": nodes.filter(Boolean) };
}

/** <script type="application/ld+json"> için güvenli serileştirme: "<" kaçışlanır → "</script>" enjeksiyonu olmaz. */
export function serializeJsonLd(data: unknown): string {
  const BS = "\\";
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);
  return JSON.stringify(data)
    .split("<").join(BS + "u003c")
    .split(LS).join(BS + "u2028")
    .split(PS).join(BS + "u2029");
}

/** Doğrulanmış firma konumu (fabrika showroom) ve öncelikli hizmet bölgesi — yerel SEO için. */
const LOCALITY = { locality: "Tuzla", region: "İstanbul", country: "TR" } as const;
/** Adresin sonundaki posta kodu + ilçe / il: "…, 34956 Tuzla / İstanbul" ya da "…, Tuzla, İstanbul 34956". */
const ADDRESS_TAIL = /,?\s*(?:(\d{5})\s+Tuzla\s*[/,]\s*İstanbul|Tuzla\s*[/,]\s*İstanbul\s+(\d{5}))\s*$/;
const postalCodeOf = (a: string) => {
  const m = a.match(ADDRESS_TAIL);
  return m?.[1] ?? m?.[2];
};
/** Haftalık saatler; kapalı gün Google'ın tam gün kapalı gösterimiyle (00:00 – 00:00) yazılır. */
const openingHours = (text: string | null) =>
  parseHours(text)?.map((r) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: r.days.map((d) => `https://schema.org/${d}`),
    opens: r.opens ?? "00:00",
    closes: r.closes ?? "00:00",
  }));
/** Hizmet bölgesi illeri (content/service-areas: 17 il). */
const AREA_SERVED = PROVINCE_NAMES.map((p) => p.name);

export function organizationNode(s: SiteSettings, logo?: { url: string; meta: ImageMeta | null }): Node {
  const site = getSiteUrl();
  const sameAs = [...new Set(socialLinks(s).map((x) => x.url))];
  const hours = openingHours(s.workingHours);
  return {
    // Kendi üretimi ve Tuzla fabrika showroomu olan şömine firması: Organization + yerel işletme alt türü.
    "@type": ["Organization", "HomeAndConstructionBusiness"],
    "@id": ids.organization(),
    name: BRAND_NAME,
    alternateName: SITE_NAME,
    url: `${site}/`,
    ...(logo
      ? {
          logo: {
            "@type": "ImageObject",
            "@id": ids.logo(),
            url: absoluteUrl(logo.url),
            contentUrl: absoluteUrl(logo.url),
            ...(logo.meta ? { width: logo.meta.width, height: logo.meta.height } : {}),
          },
          // Google Rich Results "image": doğrudan URL (logo; showroom fotoğrafı eklenince öne alınabilir).
          image: absoluteUrl(logo.url),
        }
      : {}),
    ...(s.footerDescription ? { description: s.footerDescription } : {}),
    ...(s.email ? { email: s.email } : {}),
    ...(s.phone ? { telephone: intlPhone(s.phone) } : {}),
    address: {
      "@type": "PostalAddress",
      ...(s.address ? { streetAddress: s.address.replace(ADDRESS_TAIL, "") } : {}),
      ...(s.address && postalCodeOf(s.address) ? { postalCode: postalCodeOf(s.address) } : {}),
      addressLocality: LOCALITY.locality,
      addressRegion: LOCALITY.region,
      addressCountry: LOCALITY.country,
    },
    areaServed: AREA_SERVED.map((name) => ({ "@type": "Place", name })),
    ...(s.mapsUrl ? { hasMap: s.mapsUrl } : {}),
    ...(s.phone || s.email
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            availableLanguage: ["Turkish"],
            ...(s.phone ? { telephone: intlPhone(s.phone) } : {}),
            ...(s.email ? { email: s.email } : {}),
          },
        }
      : {}),
    ...(hours ? { openingHoursSpecification: hours } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteNode(): Node {
  return {
    "@type": "WebSite",
    "@id": ids.website(),
    url: `${getSiteUrl()}/`,
    name: BRAND_NAME,
    alternateName: SITE_NAME,
    inLanguage: SITE_LANG,
    publisher: { "@id": ids.organization() },
  };
}

export type Crumb = { name: string; path: string };

export function breadcrumbNode(path: string, crumbs: Crumb[]): Node {
  return {
    "@type": "BreadcrumbList",
    "@id": ids.breadcrumb(path),
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: canonicalUrl(c.path),
    })),
  };
}

export function imageNode(path: string, image: { url: string; alt?: string | null; meta?: ImageMeta | null }): Node {
  const url = absoluteUrl(image.url);
  return {
    "@type": "ImageObject",
    "@id": ids.primaryImage(path),
    url,
    contentUrl: url,
    inLanguage: SITE_LANG,
    ...(image.alt ? { caption: image.alt } : {}),
    ...(image.meta ? { width: image.meta.width, height: image.meta.height, encodingFormat: image.meta.type } : {}),
  };
}

export function webPageNode(input: {
  path: string;
  name: string;
  description?: string;
  type?: "WebPage" | "CollectionPage" | "AboutPage" | "ContactPage" | "ItemPage";
  hasBreadcrumb?: boolean;
  hasPrimaryImage?: boolean;
  mainEntityId?: string;
  datePublished?: Date | null;
  dateModified?: Date | null;
}): Node {
  return {
    "@type": input.type ?? "WebPage",
    "@id": ids.webpage(input.path),
    url: canonicalUrl(input.path),
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    inLanguage: SITE_LANG,
    isPartOf: { "@id": ids.website() },
    ...(input.hasBreadcrumb ? { breadcrumb: { "@id": ids.breadcrumb(input.path) } } : {}),
    ...(input.hasPrimaryImage ? { primaryImageOfPage: { "@id": ids.primaryImage(input.path) } } : {}),
    ...(input.mainEntityId ? { mainEntity: { "@id": input.mainEntityId } } : {}),
    ...(input.datePublished ? { datePublished: input.datePublished.toISOString() } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified.toISOString() } : {}),
  };
}

/**
 * Product düğümü yalnızca gerçek fiyat varsa üretilir. Google, offers / review / aggregateRating içermeyen Product'ı
 * hatalı sayar; ürünler özel ölçü ve teklif usulü olduğundan fiyat girilmemiş üründe düğüm hiç basılmaz (uydurma veri yok).
 */
export function productNode(input: {
  path: string;
  name: string;
  description: string;
  images: string[];
  category?: string | null;
  modelCode?: string | null;
  brand?: string | null;
  properties: { name: string; value: string; unitText?: string | null }[];
  /** Sayfada da görünen gerçek satış fiyatı. Yoksa Product düğümü basılmaz. */
  offer?: { price: number; priceCurrency: string } | null;
}): Node | null {
  if (!input.offer || !(input.offer.price > 0)) return null;
  const brand = input.brand?.trim();
  return {
    "@type": "Product",
    "@id": ids.product(input.path),
    name: input.name,
    description: input.description,
    url: canonicalUrl(input.path),
    image: input.images.map((i) => absoluteUrl(i)),
    // Marka yalnızca admin girdiyse; Bifire ise Organization'a bağlanır, ithal markaysa yalnızca adı yazılır.
    ...(brand
      ? { brand: /^bifire$/i.test(brand) ? { "@id": ids.organization() } : { "@type": "Brand", name: brand } }
      : {}),
    offers: { "@type": "Offer", price: input.offer.price, priceCurrency: input.offer.priceCurrency, url: canonicalUrl(input.path) },
    mainEntityOfPage: { "@id": ids.webpage(input.path) },
    ...(input.category ? { category: input.category } : {}),
    ...(input.modelCode ? { model: input.modelCode, mpn: input.modelCode } : {}),
    ...(input.properties.length
      ? {
          additionalProperty: input.properties.map((p) => ({
            "@type": "PropertyValue",
            name: p.name,
            value: p.value,
            ...(p.unitText ? { unitText: p.unitText } : {}),
          })),
        }
      : {}),
  };
}

export function articleNode(input: {
  path: string;
  headline: string;
  description: string;
  image?: string | null;
  authorName?: string | null;
  datePublished?: Date | null;
  dateModified: Date;
  keywords?: string[];
  wordCount?: number;
}): Node {
  return {
    "@type": "BlogPosting",
    "@id": ids.article(input.path),
    headline: input.headline.slice(0, 110),
    description: input.description,
    url: canonicalUrl(input.path),
    inLanguage: SITE_LANG,
    mainEntityOfPage: { "@id": ids.webpage(input.path) },
    isPartOf: { "@id": ids.website() },
    ...(input.image ? { image: { "@id": ids.primaryImage(input.path) } } : {}),
    // Yazar adı girilmişse kişi; boşsa ya da marka adıyla başlıyorsa ("Bifire Şömine") kurum (uydurma yazar yok).
    author:
      input.authorName && !input.authorName.trim().toLocaleLowerCase("tr").startsWith(SITE_NAME.toLocaleLowerCase("tr"))
        ? { "@type": "Person", name: input.authorName }
        : { "@id": ids.organization() },
    publisher: { "@id": ids.organization() },
    ...(input.datePublished ? { datePublished: input.datePublished.toISOString() } : {}),
    dateModified: input.dateModified.toISOString(),
    ...(input.keywords?.length ? { keywords: input.keywords.join(", ") } : {}),
    ...(input.wordCount ? { wordCount: input.wordCount } : {}),
  };
}

export function itemListNode(path: string, items: { name: string; path: string }[]): Node {
  return {
    "@type": "ItemList",
    "@id": `${canonicalUrl(path)}#itemlist`,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, url: canonicalUrl(it.path) })),
  };
}

/** Sayfadaki görünür SSS'ler için FAQPage (yalnızca sayfada gerçekten gösterilen soru/cevaplar verilir). */
export function faqNode(path: string, items: { q: string; a: string }[]): Node | null {
  const list = items.filter((i) => i.q.trim() && i.a.trim());
  if (!list.length) return null;
  return {
    "@type": "FAQPage",
    "@id": `${canonicalUrl(path)}#faq`,
    mainEntity: list.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
}

/** Hizmet sayfaları: sağlayıcı Organization; hizmet bölgesi verilen il/ilçeler. */
export function serviceNode(input: { path: string; name: string; description: string; serviceType?: string; areaServed?: string[] }): Node {
  return {
    "@type": "Service",
    "@id": `${canonicalUrl(input.path)}#service`,
    name: input.name,
    description: input.description,
    url: canonicalUrl(input.path),
    ...(input.serviceType ? { serviceType: input.serviceType } : {}),
    provider: { "@id": ids.organization() },
    areaServed: (input.areaServed?.length ? input.areaServed : ["İstanbul"]).map((name) => ({ "@type": "Place", name })),
  };
}
