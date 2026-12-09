import "server-only";

export { verifyExportRequest } from "@/lib/crm/export-auth";

/**
 * SEO paneli (seo.bifiresomine.com) → site envanter çekme isteğinin sırrı.
 * İmza biçimi CRM çekme ucuyla aynıdır (lib/crm/export-auth.ts), ama sır AYRIDIR: biri sızarsa diğeri etkilenmez.
 * Varsayılan KAPALI: SEO_EXPORT_ENABLED=true ve en az 32 karakterlik SEO_EXPORT_HMAC_SECRET yoksa uç 404 döner.
 */
export function seoExportSecret(): string | null {
  if (process.env.SEO_EXPORT_ENABLED !== "true") return null;
  const secret = process.env.SEO_EXPORT_HMAC_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}
