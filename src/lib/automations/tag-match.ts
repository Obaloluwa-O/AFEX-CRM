export const DEFAULT_ADD_TAG_RETRY_PROMPT =
  "Sorry, I didn't catch that. Please type your state, e.g. Kaduna."

export const DEFAULT_FALLBACK_TAG_NAME = 'Needs state'

export interface TagCandidateRecord {
  id: string
  name: string
}

export interface MatchTagOptions {
  tagPrefix?: string
  aliases?: Record<string, string>
}

/**
 * Normalise reply or tag text for matching:
 * trim, lowercase, replace punctuation/symbols with spaces, collapse extra spaces.
 */
export function normalizeTagMatchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface CandidateEntry {
  tag: TagCandidateRecord
  strippedName: string
  normalizedName: string
}

/**
 * Filter existing account tags by an optional prefix (case-insensitive)
 * and strip the prefix from candidate names. Never creates new tags.
 */
export function selectCandidateTags(
  tags: TagCandidateRecord[],
  tagPrefix?: string,
): CandidateEntry[] {
  const trimmedPrefix = (tagPrefix ?? '').trim()
  const normalizedPrefix = normalizeTagMatchText(trimmedPrefix)
  if (!normalizedPrefix) {
    return tags
      .map((tag) => ({
        tag,
        strippedName: tag.name,
        normalizedName: normalizeTagMatchText(tag.name),
      }))
      .filter((c) => c.normalizedName.length > 0)
  }

  return tags
    .map((tag) => {
      const normalizedTagName = normalizeTagMatchText(tag.name)
      if (
        normalizedTagName !== normalizedPrefix &&
        !normalizedTagName.startsWith(`${normalizedPrefix} `)
      ) {
        return null
      }

      const rawTagName = tag.name.trim()
      const rawPrefixMatches = rawTagName
        .toLowerCase()
        .startsWith(trimmedPrefix.toLowerCase())
      const strippedName = rawPrefixMatches
        ? rawTagName.slice(trimmedPrefix.length).trim()
        : normalizedTagName.slice(normalizedPrefix.length).trim()
      return {
        tag,
        strippedName,
        normalizedName: normalizedTagName.slice(normalizedPrefix.length).trim(),
      }
    })
    .filter((candidate): candidate is CandidateEntry =>
      candidate !== null && candidate.normalizedName.length > 0,
    )
}

/**
 * Match a customer's reply against existing candidate tags and an optional
 * alias map. Accepts exact matches and whole-word/phrase matches inside
 * longer messages (e.g. "I'm in Kaduna").
 */
export function matchTagFromReply(
  reply: string,
  tags: TagCandidateRecord[],
  options: MatchTagOptions = {},
): TagCandidateRecord | null {
  const normReply = normalizeTagMatchText(reply)
  if (!normReply) return null

  const candidates = selectCandidateTags(tags, options.tagPrefix)
  if (candidates.length === 0) return null

  const patterns: { pattern: string; tag: TagCandidateRecord }[] = []

  for (const c of candidates) {
    patterns.push({ pattern: c.normalizedName, tag: c.tag })
  }

  if (options.aliases) {
    for (const [rawAlias, rawTarget] of Object.entries(options.aliases)) {
      const normAlias = normalizeTagMatchText(rawAlias)
      if (!normAlias || !rawTarget) continue
      const normTarget = normalizeTagMatchText(rawTarget)
      const matchedCandidate = candidates.find(
        (c) =>
          c.tag.id === rawTarget ||
          c.normalizedName === normTarget ||
          normalizeTagMatchText(c.tag.name) === normTarget,
      )
      if (matchedCandidate) {
        patterns.push({ pattern: normAlias, tag: matchedCandidate.tag })
      }
    }
  }

  // 1. Exact match on the normalised reply
  const exact = patterns.find((p) => p.pattern === normReply)
  if (exact) return exact.tag

  // 2. Whole-word / whole-phrase match inside a longer message;
  //    prefer the longest matching pattern.
  const paddedReply = ` ${normReply} `
  const phraseMatches = patterns
    .filter((p) => paddedReply.includes(` ${p.pattern} `))
    .sort((a, b) => b.pattern.length - a.pattern.length)

  return phraseMatches[0]?.tag ?? null
}

/**
 * Find an existing fallback tag (explicit fallbackTagId or "Needs state"
 * case-insensitively). Never creates a new tag.
 */
export function findFallbackTag(
  tags: TagCandidateRecord[],
  fallbackTagId?: string,
): TagCandidateRecord | null {
  if (fallbackTagId) {
    const byId = tags.find((t) => t.id === fallbackTagId)
    if (byId) return byId
  }
  const target = normalizeTagMatchText(DEFAULT_FALLBACK_TAG_NAME)
  return tags.find((t) => normalizeTagMatchText(t.name) === target) ?? null
}
