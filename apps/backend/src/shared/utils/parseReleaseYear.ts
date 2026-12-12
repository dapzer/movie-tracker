export function parseReleaseYear(releaseDate?: string): number | undefined {
  if (!releaseDate) {
    return undefined
  }

  const parsed = Number(releaseDate.slice(0, 4))
  return Number.isInteger(parsed) && parsed >= 1874 ? parsed : undefined
}
