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

const NIGERIAN_STATES_AND_FCT = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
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

  it('trims tag names before checking the configured prefix without mutating them', () => {
    const tag = { id: 't-oyo', name: '  State: OYO  ' }
    expect(selectCandidateTags([tag], ' state: ')).toEqual([
      { tag, strippedName: 'OYO', normalizedName: 'oyo' },
    ])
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

  it.each(NIGERIAN_STATES_AND_FCT)(
    'matches %s regardless of case, surrounding whitespace, or punctuation',
    (state) => {
      const tag = { id: `state-${state}`, name: `  State: ${state.toUpperCase()}  ` }
      const punctuatedReply = `  ${state.toLowerCase().replace(/\s+/g, '-')}!  `

      expect(
        matchTagFromReply(punctuatedReply, [tag], { tagPrefix: ' state: ' }),
      ).toEqual(tag)
    },
  )

  it('normalizes punctuation and spacing in the configured prefix and stored tag name', () => {
    const tag = { id: 't-ondo', name: ' STATE -   ONDO ' }
    expect(matchTagFromReply('Ondo', [tag], { tagPrefix: 'state:' })).toEqual(tag)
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

  it('normalizes alias keys and targets before whole-phrase matching', () => {
    const tag = { id: 't-oyo', name: 'State: OYO' }
    const aliases = { '  North--Central! ': '  OYO  ' }

    expect(
      matchTagFromReply('We are in NORTH   CENTRAL.', [tag], {
        tagPrefix: 'State: ',
        aliases,
      }),
    ).toEqual(tag)
    expect(
      matchTagFromReply('Northwestern', [tag], { tagPrefix: 'State: ', aliases }),
    ).toBeNull()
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

  it('normalizes case, whitespace, and punctuation on fallback tag names', () => {
    const fallback = { id: 't-needs', name: '  NEEDS---STATE!  ' }
    expect(findFallbackTag([fallback])).toEqual(fallback)
  })

  it('prefers explicit fallbackTagId when present', () => {
    expect(findFallbackTag(TAGS, 't-vip')).toEqual({ id: 't-vip', name: 'VIP' })
  })

  it('returns null when no fallback tag exists', () => {
    expect(findFallbackTag([{ id: 't-1', name: 'State: Lagos' }])).toBeNull()
  })
})
