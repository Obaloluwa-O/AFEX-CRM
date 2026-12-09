import { describe, expect, it } from 'vitest'
import {
  findFallbackTag,
  matchTagFromReply,
  normalizeTagMatchText,
  selectCandidateTags,
} from './tag-match'

const TAGS = [
  { id: 't-kaduna', name: 'State: Kaduna' },
  { id: 't-lagos', name: 'State: Lagos' },
  { id: 't-fct', name: 'State: FCT' },
  { id: 't-akwa', name: 'State: Akwa Ibom' },
  { id: 't-oyo', name: 'State: Oyo' },
  { id: 't-imo', name: 'State: Imo' },
  { id: 't-vip', name: 'VIP' },
  { id: 't-needs', name: 'Needs state' },
]

describe('normalizeTagMatchText', () => {
  it('trims, lowercases, removes punctuation, and collapses spaces', () => {
    expect(normalizeTagMatchText('  Akwa-Ibom!!  ')).toBe('akwa ibom')
    expect(normalizeTagMatchText("  I'm   in   Kaduna. ")).toBe('i m in kaduna')
    expect(normalizeTagMatchText('F.C.T., Abuja?')).toBe('f c t abuja')
  })
})

describe('selectCandidateTags', () => {
  it('filters by prefix case-insensitively and strips the prefix', () => {
    const candidates = selectCandidateTags(TAGS, 'State: ')
    expect(candidates.map((c) => c.strippedName)).toEqual([
      'Kaduna',
      'Lagos',
      'FCT',
      'Akwa Ibom',
      'Oyo',
      'Imo',
    ])
  })

  it('returns all tags when prefix is empty', () => {
    expect(selectCandidateTags(TAGS, '')).toHaveLength(TAGS.length)
  })
})

describe('matchTagFromReply', () => {
  const aliases = {
    abuja: 'FCT',
    fct: 'FCT',
    'akwa ibom': 'Akwa Ibom',
    'akwa-ibom': 'Akwa Ibom',
  }

  it('matches exact normalized state names within the configured prefix', () => {
    expect(
      matchTagFromReply('  KADUNA! ', TAGS, { tagPrefix: 'State: ', aliases }),
    )?.toEqual({ id: 't-kaduna', name: 'State: Kaduna' })
  })

  it('matches state name inside a longer message', () => {
    expect(
      matchTagFromReply("I'm in Kaduna", TAGS, { tagPrefix: 'State: ', aliases }),
    )?.toEqual({ id: 't-kaduna', name: 'State: Kaduna' })
  })

  it('matches aliases from the config map', () => {
    expect(
      matchTagFromReply('I live in Abuja', TAGS, { tagPrefix: 'State: ', aliases }),
    )?.toEqual({ id: 't-fct', name: 'State: FCT' })

    expect(
      matchTagFromReply('FCT', TAGS, { tagPrefix: 'State: ', aliases }),
    )?.toEqual({ id: 't-fct', name: 'State: FCT' })

    expect(
      matchTagFromReply('akwa-ibom', TAGS, { tagPrefix: 'State: ', aliases }),
    )?.toEqual({ id: 't-akwa', name: 'State: Akwa Ibom' })
  })

  it('does not match tags outside the prefix or partial words', () => {
    expect(
      matchTagFromReply('VIP', TAGS, { tagPrefix: 'State: ', aliases }),
    ).toBeNull()
    expect(
      matchTagFromReply('I drive a toyota limousine', TAGS, { tagPrefix: 'State: ', aliases }),
    ).toBeNull()
  })
})

describe('findFallbackTag', () => {
  it('finds "Needs state" case-insensitively when no explicit fallbackTagId is set', () => {
    expect(findFallbackTag(TAGS)).toEqual({ id: 't-needs', name: 'Needs state' })
  })

  it('prefers explicit fallbackTagId when present', () => {
    expect(findFallbackTag(TAGS, 't-vip')).toEqual({ id: 't-vip', name: 'VIP' })
  })

  it('returns null when no fallback tag exists', () => {
    expect(findFallbackTag([{ id: 't-1', name: 'State: Lagos' }])).toBeNull()
  })
})
