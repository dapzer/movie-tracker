export function normalizeRecommendationTitle(title: string): string {
  const normalized = title
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ")

  return normalized || title.trim().replace(/\s+/g, " ").toLowerCase()
}
