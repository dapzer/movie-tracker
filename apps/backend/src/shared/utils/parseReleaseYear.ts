const RELEASE_YEAR_MIN = 1874
const RELEASE_YEAR_MAX = 2200

export function parseReleaseYear(releaseDate?: string): number | undefined {
  if (!releaseDate) {
    return undefined
  }

  const match = /^(\d{4})/.exec(releaseDate)
  if (!match) {
    return undefined
  }

  const parsed = Number(match[1])
  return parsed >= RELEASE_YEAR_MIN && parsed <= RELEASE_YEAR_MAX ? parsed : undefined
}
