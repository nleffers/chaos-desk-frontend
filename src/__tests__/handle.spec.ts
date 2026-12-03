import { describe, expect, it } from 'vitest'

import { cleanHandle, handleFrom } from '@/handle'

describe('handleFrom', () => {
  it('makes a handle from a company name', () => {
    expect(handleFrom('Acme')).toBe('acme')
    expect(handleFrom('Acme Support, Inc.')).toBe('acme-support-inc')
    expect(handleFrom('  --Weird--  Name  ')).toBe('weird-name')
  })

  // Matches what the API's parameterize gives for these (API repo, spec/models/company_spec.rb).
  it('removes accents rather than dropping the letters', () => {
    expect(handleFrom('Ünïcödé Café')).toBe('unicode-cafe')
  })

  it('keeps it to 40 characters, with no hyphen at the end', () => {
    expect(handleFrom(`${'a'.repeat(39)} bcd`)).toBe('a'.repeat(39))
  })

  it("gives nothing for a name it can't use", () => {
    expect(handleFrom('東京')).toBe('')
    expect(handleFrom('')).toBe('')
  })
})

describe('cleanHandle', () => {
  it('lowercases and keeps only letters, digits and hyphens', () => {
    expect(cleanHandle('Acme_Help! 2')).toBe('acmehelp2')
  })

  it('leaves a hyphen at the end, so one can be typed before the next word', () => {
    expect(cleanHandle('acme-')).toBe('acme-')
  })
})
