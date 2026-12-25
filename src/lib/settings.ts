import "server-only";
import { cache } from "react";
import type { SiteSetting } from "@prisma/client";
import { prisma } from "@/lib/db";

export type SiteSettings = SiteSetting;

const EMPTY: Omit<SiteSetting, "updatedAt"> = {
  id: "site",
  companyName: "Bifire",
  logoUrl: null,
  faviconUrl: null,
  phone: null,
  whatsapp: null,
  whatsappMessage: null,
  email: null,
  address: null,
  mapsUrl: null,
  mapsEmbedUrl: null,
  workingHours: null,
  instagramUrl: null,
  facebookUrl: null,
  youtubeUrl: null,
  linkedinUrl: null,
  pinterestUrl: null,
  footerDescription: null,
  defaultOgImage: null,
  aboutImage: null,
  aboutImageAlt: null,
  aboutImageCaption: null,
  aboutVideo: null,
  featureImage: null,
  featureImageAlt: null,
  featureVideo: null,
  showroomImage: null,
  showroomImageAlt: null,
  designBeforeImage: null,
  designAfterImage: null,
  designMaterialImage: null,
};

/** İstek başına tek sorgu. Kayıt yoksa (ilk kurulum) boş varsayılanlar döner — sayfa asla kırılmaz. */
export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  const row = await prisma.siteSetting.findUnique({ where: { id: "site" } });
  return row ?? { ...EMPTY, updatedAt: new Date(0) };
});

/** Yerel numara (0554 …) → E.164 (+90554…). Uluslararası yazılmış numara (+… veya 00…) ülke koduyla korunur. */
export function intlPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (phone.trim().startsWith("+")) return `+${d}`;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (d.length === 11 && d.startsWith("0")) return `+90${d.slice(1)}`;
  if (d.length === 12 && d.startsWith("90")) return `+${d}`;
  if (d.length === 10) return `+90${d}`;
  return d;
}

export function telHref(phone: string): string {
  return `tel:${intlPhone(phone)}`;
}

/** wa.me bağlantısı; numara ve hazır mesaj Site Ayarları'ndan gelir (hard-code yok). */
export function whatsappHref(settings: Pick<SiteSettings, "whatsapp" | "whatsappMessage">, context?: string): string | null {
  const digits = settings.whatsapp?.replace(/\D/g, "");
  if (!digits) return null;
  const base = settings.whatsappMessage?.trim() || "Merhaba, şömine modelleriniz hakkında bilgi almak istiyorum.";
  const text = context ? `${base}\n${context}` : base;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function socialLinks(s: SiteSettings): { kind: "instagram" | "facebook" | "youtube" | "linkedin" | "pinterest"; url: string; label: string }[] {
  const list = [
    { kind: "instagram" as const, url: s.instagramUrl, label: "Instagram" },
    { kind: "facebook" as const, url: s.facebookUrl, label: "Facebook" },
    { kind: "youtube" as const, url: s.youtubeUrl, label: "YouTube" },
    { kind: "linkedin" as const, url: s.linkedinUrl, label: "LinkedIn" },
    { kind: "pinterest" as const, url: s.pinterestUrl, label: "Pinterest" },
  ];
  return list.filter((x): x is typeof x & { url: string } => Boolean(x.url));
}

/** Showroom görseli: özel showroom fotoğrafı yoksa manifesto görseline düşer. */
export function showroomImageOf(s: SiteSettings): { url: string | null; alt: string | null } {
  return s.showroomImage ? { url: s.showroomImage, alt: s.showroomImageAlt } : { url: s.aboutImage, alt: s.aboutImageAlt };
}
