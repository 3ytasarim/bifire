import { collectGuideDrafts, collectSitePages } from "@/lib/seo/site-pages";
import { seoExportSecret, verifyExportRequest } from "@/lib/seo/export-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/seo/export/pages
 *
 * SEO panelinin sayfa envanterini çekmesi için. Yalnız okur; sitenin davranışını değiştirmez.
 * `pages`: site haritasıyla BİREBİR aynı liste (lib/seo/site-pages.ts) + tür, başlık, rehber no, kategori.
 * `drafts`: rehber numarası olan, henüz yayında olmayan yazılar (site haritasına girmez).
 * Yetki: HMAC imzası (X-Bifire-Timestamp / -Nonce / -Signature). Kapalıyken veya imza yoksa ayrıntı verilmez.
 */
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export async function GET(req: Request) {
  const secret = seoExportSecret();
  if (!secret) return json({ error: { code: "not_found" } }, 404);

  const url = new URL(req.url);
  const auth = verifyExportRequest({
    secret,
    timestamp: req.headers.get("x-bifire-timestamp"),
    nonce: req.headers.get("x-bifire-nonce"),
    signature: req.headers.get("x-bifire-signature"),
    pathAndQuery: url.pathname + url.search,
  });
  if (!auth.ok) return json({ error: { code: auth.code } }, 401);

  const [pages, drafts] = await Promise.all([collectSitePages(), collectGuideDrafts()]);
  return json({
    version: 1,
    generatedAt: new Date().toISOString(),
    pages: pages.map((p) => ({
      url: p.url,
      type: p.type,
      title: p.title ?? null,
      guideNo: p.guideNo ?? null,
      category: p.category ?? null,
      publishedAt: iso(p.publishedAt),
      updatedAt: iso(p.lastModified),
      // Listedeki her URL self-canonical ve indexlenebilirdir (site haritası kuralı).
      canonical: p.url,
      noindex: false,
    })),
    drafts: drafts.map((d) => ({ url: d.url, title: d.title, guideNo: d.guideNo, category: d.category, scheduledAt: iso(d.scheduledAt), updatedAt: iso(d.updatedAt) })),
  });
}
