import "server-only";
import sanitizeHtml from "sanitize-html";

/**
 * Zengin metin editöründen (Tiptap) gelen HTML'in sunucu tarafı süzgeci. Editör zaten kendi şemasıyla
 * yapıştırılan HTML'i temizler; bu ikinci katman doğrudan POST edilen içeriğe karşı da korur (XSS).
 * H1 bilinçli olarak yok: sayfanın H1'i başlık alanıdır.
 */
const ALLOWED_TAGS = [
  "p",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "a",
  "blockquote",
  "hr",
  "br",
  "img",
  // Karşılaştırma tabloları (rehber makaleleri, ürün metinleri)
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  // Rehber makaleleri: açıklamalı görsel ve kaydırılabilir tablo kutusu (div yalnızca .bf-scroll olarak kalır)
  "figure",
  "figcaption",
  "div",
];

/** public/rehber-dosyalari: makalelerdeki şema görselleri ve indirilebilir formlar. */
const GUIDE_FILES = "/rehber-dosyalari/";

export function sanitizeRichText(html: string | null | undefined): string {
  if (!html) return "";
  const clean = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "rel", "target", "download"],
      img: ["src", "alt", "width", "height"],
      h2: ["id"],
      th: ["scope"],
      div: ["role", "aria-label", "tabindex"],
    },
    allowedClasses: { p: ["bf-form"], div: ["bf-scroll"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    transformTags: {
      // Yalnızca içindekiler menüsünün kimlikleri (withHeadingIds) korunur; başka id kabul edilmez.
      h2: (tagName, attribs) => ({ tagName, attribs: /^bolum-[0-9]+$/.test(attribs.id ?? "") ? { id: attribs.id! } : ({} as Record<string, string>) }),
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const external = /^https?:\/\//i.test(href);
        return {
          tagName,
          attribs: {
            href,
            ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
            ...(href.startsWith(GUIDE_FILES) && "download" in attribs ? { download: href.slice(GUIDE_FILES.length) } : {}),
          },
        };
      },
      // Tablo kutusu dışındaki div'ler izinli olmayan bir ada çevrilir: etiket düşer, içindeki metin kalır.
      div: (_tagName, attribs) =>
        attribs.class === "bf-scroll"
          ? { tagName: "div", attribs: { class: "bf-scroll", role: "region", "aria-label": attribs["aria-label"] || "Tablo", tabindex: "0" } }
          : { tagName: "x-div", attribs: {} as Record<string, string> },
    },
    // Görsel yalnızca kendi medya deposundan (/uploads/...) veya https kaynaktan olabilir; diğerleri tamamen atılır.
    exclusiveFilter: (frame) => frame.tag === "img" && !/^(\/uploads\/|\/rehber-dosyalari\/|https:\/\/)/.test(frame.attribs.src ?? ""),
    disallowedTagsMode: "discard",
  });
  // Tiptap boş editörde "<p></p>" üretir; boş başlıklar da (yanlışlıkla uygulanan H2 vb.) atılır.
  return clean.replace(/<(p|h2|h3|h4|blockquote)>\s*(<br\s*\/?>)?\s*<\/\1>/g, "").trim();
}

/** HTML'den düz metin (özet, meta description, okuma süresi için). */
export function htmlToText(html: string | null | undefined): string {
  return sanitizeHtml(html ?? "", { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
