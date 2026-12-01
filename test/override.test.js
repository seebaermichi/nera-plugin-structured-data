import { afterEach, describe, expect, it, vi } from 'vitest'
import * as plugin from '../index.js'
import { normalizeConfig } from '../src/config.js'
import { createGraphBuilder } from '../src/graph.js'
import { OVERRIDE_KEY, applyOverride } from '../src/override.js'
import { serialize } from '../src/serialize.js'
import { site } from './helpers.js'

const SITE = 'https://example.com'
const ENTITY_ID = `${SITE}/#entity`
const WEBSITE_ID = `${SITE}/#website`
const config = { entity: { type: 'ProfessionalService', name: 'Example GmbH' } }

// The graph as a site receives it: built, serialised, parsed back. Undefined
// when nothing is emitted for the page.
function emit(meta, { onWarning = () => {}, site: url = SITE } = {}) {
    const build = createGraphBuilder({
        config: normalizeConfig(config),
        site: url,
        app: { lang: 'en', name: 'Example' },
        onWarning,
    })
    const json = serialize(build(meta))
    return json === undefined ? undefined : JSON.parse(json)['@graph']
}

// The third node, the page's own one, if any.
const pageNode = (graph) => graph[2]

const page = { layout: 'pages/default.pug', href: '/about.html', title: 'About' }
const post = {
    layout: 'pages/post.pug',
    href: '/blog/hello.html',
    title: 'Hello',
    is_blog_en: true,
    date: new Date(Date.UTC(2026, 9, 1)),
}
const event = {
    '@type': 'Event',
    name: 'Meetup',
    startDate: new Date(Date.UTC(2026, 11, 3, 18, 30)),
    location: {
        '@type': 'Place',
        name: 'Hall',
        address: { '@type': 'PostalAddress', addressLocality: 'Berlin' },
    },
}

describe('applyOverride', () => {
    const scaffold = { '@id': `${SITE}/about.html#page`, url: `${SITE}/about.html`, inLanguage: 'en' }
    const generated = { '@id': `${SITE}/blog/hello.html#page`, '@type': 'BlogPosting', headline: 'Hello' }

    it('returns the generated node when there is no override', () => {
        expect(applyOverride({ generated, scaffold, href: '/a.html' })).toBe(generated)
        expect(applyOverride({ scaffold, href: '/a.html' })).toBeUndefined()
    })

    it('returns false for structured_data: false', () => {
        expect(applyOverride({ override: false, generated, scaffold, href: '/a.html' })).toBe(false)
    })

    it('merges into a new object and never mutates its inputs', () => {
        const override = { headline: 'Other', about: { '@type': 'Thing', name: 'X' } }
        const before = structuredClone({ override, generated, scaffold })
        const node = applyOverride({ override, generated, scaffold, href: '/a.html' })
        expect(node).not.toBe(generated)
        expect(node.about).not.toBe(override.about)
        expect({ override, generated, scaffold }).toEqual(before)
    })
})

describe('the structured_data escape hatch', () => {
    it('shallow-merges an object over the generated article node', () => {
        const graph = emit({ ...post, [OVERRIDE_KEY]: { headline: 'Better', keywords: ['a', 'b'] } })
        expect(pageNode(graph)).toMatchObject({
            '@type': 'BlogPosting',
            headline: 'Better',
            keywords: ['a', 'b'],
            datePublished: '2026-10-01T00:00:00Z',
            author: { '@id': ENTITY_ID },
        })
    })

    it('replaces a nested value whole rather than merging into it', () => {
        const base = emit(post)
        expect(pageNode(base).author).toEqual({ '@id': ENTITY_ID })
        const graph = emit({ ...post, [OVERRIDE_KEY]: { author: { '@type': 'Person', name: 'Jane' } } })
        expect(pageNode(graph).author).toEqual({ '@type': 'Person', name: 'Jane' })
    })

    it('can change the article type', () => {
        const graph = emit({ ...post, [OVERRIDE_KEY]: { '@type': 'NewsArticle' } })
        expect(pageNode(graph)['@type']).toBe('NewsArticle')
        expect(pageNode(graph).headline).toBe('Hello')
    })

    it('removes a generated key set to null', () => {
        const graph = emit({ ...post, [OVERRIDE_KEY]: { datePublished: null, publisher: null } })
        expect(pageNode(graph)).not.toHaveProperty('datePublished')
        expect(pageNode(graph)).not.toHaveProperty('publisher')
        expect(pageNode(graph).headline).toBe('Hello')
    })

    it('builds a node from scratch on a non-article page, nested objects kept verbatim', () => {
        const graph = emit({ ...page, [OVERRIDE_KEY]: event })
        expect(graph).toHaveLength(3)
        expect(pageNode(graph)).toEqual({
            '@id': `${SITE}/about.html#page`,
            '@type': 'Event',
            inLanguage: 'en',
            location: {
                '@type': 'Place',
                address: { '@type': 'PostalAddress', addressLocality: 'Berlin' },
                name: 'Hall',
            },
            name: 'Meetup',
            startDate: '2026-12-03T18:30:00.000Z',
            url: `${SITE}/about.html`,
        })
    })

    it('writes dates at any depth the D6 way', () => {
        const override = {
            '@type': 'Event',
            startDate: new Date(Date.UTC(2026, 11, 3)),
            subEvent: [{ '@type': 'Event', startDate: new Date(Date.UTC(2026, 11, 4)) }],
        }
        const node = pageNode(emit({ ...page, [OVERRIDE_KEY]: override }))
        expect(node.startDate).toBe('2026-12-03')
        expect(node.subEvent[0].startDate).toBe('2026-12-04')
    })

    it('honours base_path in the scaffold', () => {
        const graph = emit({ ...page, [OVERRIDE_KEY]: { '@type': 'AboutPage' } }, { site: `${SITE}/sub` })
        expect(pageNode(graph)['@id']).toBe(`${SITE}/sub/about.html#page`)
        expect(pageNode(graph).url).toBe(`${SITE}/sub/about.html`)
    })

    it('drops the whole block for structured_data: false, without date warnings', () => {
        const onWarning = vi.fn()
        expect(emit({ ...post, date: 'soon', [OVERRIDE_KEY]: false }, { onWarning })).toBeUndefined()
        expect(emit({ ...page, [OVERRIDE_KEY]: false })).toBeUndefined()
        expect(onWarning).not.toHaveBeenCalled()
    })

    it.each([
        ['a string', 'Event', 'the string "Event"'],
        ['a list', [{ '@type': 'Event' }], 'a list'],
        ['a number', 42, 'number 42'],
        ['true', true, 'boolean true'],
        ['an empty value', null, 'an empty value'],
        ['a date', new Date(Date.UTC(2026, 0, 1)), 'a date'],
    ])('ignores %s with one warning naming the page', (_, value, got) => {
        const onWarning = vi.fn()
        const withOverride = emit({ ...post, [OVERRIDE_KEY]: value }, { onWarning })
        expect(withOverride).toEqual(emit(post))
        expect(onWarning).toHaveBeenCalledTimes(1)
        expect(onWarning.mock.calls[0][0]).toBe(
            `/blog/hello.html: ignoring structured_data, expected a map of schema.org properties or false, got ${got}`,
        )
        const plain = emit({ ...page, [OVERRIDE_KEY]: value }, { onWarning: () => {} })
        expect(plain).toHaveLength(2)
    })

    it.each([
        ['a non-article page without @type', page, { name: 'Meetup' }],
        ['an article whose @type is removed', post, { '@type': null }],
        ['an empty @type', page, { '@type': ' ' }],
        ['an empty @type list', page, { '@type': [] }],
        ['a non-string @type', post, { '@type': 42 }],
    ])('ignores %s with one warning', (_, meta, override) => {
        const onWarning = vi.fn()
        expect(emit({ ...meta, [OVERRIDE_KEY]: override }, { onWarning })).toEqual(emit(meta))
        expect(onWarning).toHaveBeenCalledTimes(1)
        expect(onWarning.mock.calls[0][0]).toBe(
            `${meta.href}: ignoring structured_data, the node has no @type; set structured_data.@type (e.g. Event)`,
        )
    })

    it('accepts a list of types', () => {
        const graph = emit({ ...page, [OVERRIDE_KEY]: { '@type': ['Event', 'BusinessEvent'] } })
        expect(pageNode(graph)['@type']).toEqual(['Event', 'BusinessEvent'])
    })

    it.each([ENTITY_ID, WEBSITE_ID, null, 'https://elsewhere.example/#x'])(
        'never lets @id %s replace the page id, and warns',
        (id) => {
            const onWarning = vi.fn()
            const graph = emit({ ...post, [OVERRIDE_KEY]: { '@id': id, headline: 'Kept' } }, { onWarning })
            expect(graph.map((node) => node['@id'])).toEqual([
                ENTITY_ID,
                WEBSITE_ID,
                `${SITE}/blog/hello.html#page`,
            ])
            expect(pageNode(graph).headline).toBe('Kept')
            expect(onWarning).toHaveBeenCalledWith(
                '/blog/hello.html: ignoring structured_data.@id, the page node\'s id is always '
                    + `${SITE}/blog/hello.html#page`,
            )
        },
    )

    it('keeps one page\'s override out of every other page', () => {
        const build = createGraphBuilder({ config: normalizeConfig(config), site: SITE, app: { lang: 'en' } })
        const override = { '@type': 'Event', location: { '@type': 'Place', name: 'Hall' } }
        const first = build({ ...page, [OVERRIDE_KEY]: override })
        first['@graph'][2].location.name = 'Changed'
        first['@graph'][0].name = 'Changed'
        expect(override.location.name).toBe('Hall')
        const second = build({ ...page, href: '/other.html' })
        expect(second['@graph']).toHaveLength(2)
        expect(second['@graph'][0].name).toBe('Example GmbH')
        const third = build({ ...page, href: '/third.html', [OVERRIDE_KEY]: override })
        expect(third['@graph'][2].location.name).toBe('Hall')
    })
})

describe('getMetaData with structured_data', () => {
    afterEach(() => vi.restoreAllMocks())

    it('sets no meta.structuredData on a page with structured_data: false', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        vi.spyOn(process, 'cwd').mockReturnValue(
            site({ 'config/structured-data.yaml': 'entity:\n    name: Example GmbH\n' }),
        )
        const off = { content: 'x', meta: { ...page, [OVERRIDE_KEY]: false } }
        const on = { content: 'y', meta: { ...page, href: '/b.html' } }
        const [first, second] = plugin.getMetaData({
            app: { lang: 'en', origin: SITE },
            pagesData: [off, on],
        })
        expect(first).toBe(off)
        expect(first.meta).not.toHaveProperty('structuredData')
        expect(second.meta.structuredData).toBeTypeOf('string')
        expect(warn).not.toHaveBeenCalled()
    })

    it('prints the malformed-input warning with the plugin prefix and still builds the page', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        vi.spyOn(process, 'cwd').mockReturnValue(
            site({ 'config/structured-data.yaml': 'entity:\n    name: Example GmbH\n' }),
        )
        const [result] = plugin.getMetaData({
            app: { lang: 'en', origin: SITE },
            pagesData: [{ content: 'x', meta: { ...page, [OVERRIDE_KEY]: 'Event' } }],
        })
        expect(JSON.parse(result.meta.structuredData)['@graph']).toHaveLength(2)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn.mock.calls[0][0]).toMatch(/^⚠️ plugin-structured-data: \/about\.html: ignoring structured_data/)
    })
})
