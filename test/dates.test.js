import { describe, expect, it, vi } from 'vitest'
import { MODIFIED_KEYS, PUBLISHED_KEYS, formatDate, pickDate, withTime } from '../src/dates.js'

describe('formatDate', () => {
    it('writes a Date at UTC midnight as YYYY-MM-DD', () => {
        expect(formatDate(new Date(Date.UTC(2026, 9, 1)))).toBe('2026-10-01')
        expect(formatDate(new Date('2026-01-05T00:00:00Z'))).toBe('2026-01-05')
    })

    it('writes any other Date as a full ISO 8601 string', () => {
        expect(formatDate(new Date('2026-10-01T08:30:00Z'))).toBe('2026-10-01T08:30:00.000Z')
        expect(formatDate(new Date('2026-10-01T00:00:00.001Z'))).toBe('2026-10-01T00:00:00.001Z')
    })

    it('keeps an ISO 8601 string as written, a space becoming T', () => {
        expect(formatDate('2026-10-01')).toBe('2026-10-01')
        expect(formatDate(' 2026-10-01 ')).toBe('2026-10-01')
        expect(formatDate('2026-10-01T10:00:00+02:00')).toBe('2026-10-01T10:00:00+02:00')
        expect(formatDate('2026-10-01 10:00')).toBe('2026-10-01T10:00')
        expect(formatDate('2026-10-01T10:00:00.5Z')).toBe('2026-10-01T10:00:00.5Z')
    })

    it('gives undefined for anything that is not a real date', () => {
        expect(formatDate(new Date('nope'))).toBeUndefined()
        expect(formatDate('2026-02-30')).toBeUndefined()
        expect(formatDate('2026-13-01')).toBeUndefined()
        expect(formatDate('2026-10-01T25:00')).toBeUndefined()
        expect(formatDate('1. Oktober 2026')).toBeUndefined()
        expect(formatDate('10/01/2026')).toBeUndefined()
        expect(formatDate(1759276800000)).toBeUndefined()
        expect(formatDate(undefined)).toBeUndefined()
    })
})

describe('pickDate', () => {
    it('uses the first present key, in D6 order', () => {
        expect(PUBLISHED_KEYS).toEqual(['date', 'datePublished', 'createdAt'])
        expect(MODIFIED_KEYS).toEqual(['updatedAt', 'updated', 'lastmod'])
        const createdAt = new Date('2026-01-01T12:00:00Z')
        expect(pickDate({ date: '2026-03-01', datePublished: '2026-02-01', createdAt }, PUBLISHED_KEYS)).toBe('2026-03-01')
        expect(pickDate({ datePublished: '2026-02-01', createdAt }, PUBLISHED_KEYS)).toBe('2026-02-01')
        expect(pickDate({ createdAt }, PUBLISHED_KEYS)).toBe('2026-01-01T12:00:00.000Z')
        expect(pickDate({ lastmod: '2026-04-01' }, MODIFIED_KEYS)).toBe('2026-04-01')
    })

    it('skips empty values and gives undefined when no key is present', () => {
        expect(pickDate({ date: '', datePublished: null, createdAt: '2026-01-01' }, PUBLISHED_KEYS)).toBe('2026-01-01')
        expect(pickDate({}, MODIFIED_KEYS)).toBeUndefined()
        expect(pickDate(undefined, MODIFIED_KEYS)).toBeUndefined()
    })

    it('reports an unparseable first value and leaves the field out', () => {
        const onInvalid = vi.fn()
        expect(pickDate({ date: 'soon', createdAt: '2026-01-01' }, PUBLISHED_KEYS, onInvalid)).toBeUndefined()
        expect(onInvalid).toHaveBeenCalledExactlyOnceWith('date', 'soon')
    })
})

describe('withTime', () => {
    // Google's Rich Results Test flags a date-only datePublished as an
    // invalid date/time value without a time zone (field test, 1.0.0).
    it('gives a plain day a midnight UTC time', () => {
        expect(withTime('2026-11-21')).toBe('2026-11-21T00:00:00Z')
        expect(withTime(formatDate(new Date('2026-11-21')))).toBe('2026-11-21T00:00:00Z')
    })

    it('leaves a date-time and a missing date unchanged', () => {
        expect(withTime('2026-11-21T09:30:00+01:00')).toBe('2026-11-21T09:30:00+01:00')
        expect(withTime('2026-09-01T10:20:30.000Z')).toBe('2026-09-01T10:20:30.000Z')
        expect(withTime(undefined)).toBeUndefined()
    })
})
