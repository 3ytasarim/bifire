import { parseHours } from "@/lib/hours";

/** Çalışma saatleri satırları (gün · saat). Biçime uymayan eski serbest metin olduğu gibi gösterilir. */
export function HoursList({ text, className = "" }: { text: string; className?: string }) {
  const rules = parseHours(text);
  if (!rules) return <span className={`block whitespace-pre-line ${className}`}>{text}</span>;
  return (
    <span className={`block space-y-1 ${className}`}>
      {rules.map((r) => (
        <span key={r.label} className="flex justify-between gap-4">
          <span>{r.label}</span>
          <span className="whitespace-nowrap tabular-nums">{r.value}</span>
        </span>
      ))}
    </span>
  );
}
