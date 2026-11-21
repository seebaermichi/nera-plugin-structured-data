import { describe, expect, it } from 'vitest'
import { compact, escapeJson, serialize } from '../src/serialize.js'

describe('compact', () => {
    it('drops undefined, null, blank strings, non-finite numbers and empty containers', () => {
        expect(compact({
            a: undefined,
            b: null,
            c: '',
            d: '   ',
            e: [],
            f: {},
            g: [null, '', {}],
            h: { i: { j: undefined } },
            k: NaN,
            l: Infinity,
            keep: 'x',
        })).toEqual({ keep: 'x' })
    })

    it('keeps false and 0', () => {
        expect(compact({ a: false, b: 0 })).toEqual({ a: false, b: 0 })
    })

    it('returns undefined when nothing is left', () => {
        expect(compact({ a: { b: null } })).toBeUndefined()
        expect(compact([])).toBeUndefined()
        expect(compact(null)).toBeUndefined()
    })

    it('sorts object keys and keeps array order', () => {
        const result = compact({ name: 'n', '@type': 'T', '@id': 'i', list: ['b', 'a'] })
        expect(Object.keys(result)).toEqual(['@id', '@type', 'list', 'name'])
        expect(result.list).toEqual(['b', 'a'])
    })

    it('leaves non-plain objects such as a Date as leaves', () => {
        const date = new Date('2026-10-01T00:00:00Z')
        expect(compact({ date }).date).toBe(date)
    })
})

describe('escapeJson', () => {
    it('escapes <, >, &, U+2028 and U+2029 as \\uXXXX', () => {
        expect(escapeJson('"<>&\u2028\u2029"')).toBe('"\\u003c\\u003e\\u0026\\u2028\\u2029"')
    })
})

describe('serialize', () => {
    it('never lets </script> or <!-- through, and parses back to the original', () => {
        const value = {
            name: 'A </script><script>alert(1)</script> B',
            description: '<!-- comment --> & more',
            url: 'https://example.com/?a=1&b=2',
        }
        const json = serialize(value)
        expect(json).not.toMatch(/[<>&]/)
        expect(json).not.toContain('</script')
        expect(json).not.toContain('<!--')
        expect(JSON.parse(json)).toEqual(value)
    })

    it('is byte-identical across runs and insertion orders', () => {
        const a = { '@context': 'https://schema.org', '@graph': [{ name: 'n', '@type': 'Organization', '@id': 'x' }] }
        const b = { '@graph': [{ '@id': 'x', '@type': 'Organization', name: 'n' }], '@context': 'https://schema.org' }
        expect(serialize(a)).toBe(serialize(a))
        expect(serialize(a)).toBe(serialize(b))
        expect(serialize(a)).toBe('{"@context":"https://schema.org","@graph":[{"@id":"x","@type":"Organization","name":"n"}]}')
    })

    it('omits empty fields from the output', () => {
        expect(serialize({ '@type': 'WebSite', name: undefined, url: '' })).toBe('{"@type":"WebSite"}')
    })

    it('returns undefined when nothing is left to emit', () => {
        expect(serialize({ a: null })).toBeUndefined()
    })
})
