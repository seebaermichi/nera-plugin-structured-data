import { describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config.js'
import { ENTITY_KEYS, createGraphBuilder, parseOpeningHours } from '../src/graph.js'
import { serialize } from '../src/serialize.js'

const SITE = 'https://example.com'

// The graph as a site receives it: built, serialised, parsed back.
function emit(raw, meta, { site = SITE, app = { lang: 'en', name: 'Example' }, onWarning } = {}) {
    const build = createGraphBuilder({ config: normalizeConfig(raw), site, app, onWarning })
    return JSON.parse(serialize(build(meta)))
}

const node = (graph, type) => graph['@graph'].find((item) => [].concat(item['@type']).includes(type))

// Every `{ "@id": … }` reference object anywhere in the graph.
function references(value, found = []) {
    if (Array.isArray(value)) value.forEach((item) => references(item, found))
    else if (value && typeof value === 'object') {
        const keys = Object.keys(value)
        if (keys.length === 1 && keys[0] === '@id') found.push(value['@id'])
        else keys.forEach((key) => references(value[key], found))
    }
    return found
}

// Every leaf that is undefined, null, '' or an empty container.
function empties(value, at = '$', found = []) {
    if (value === undefined || value === null || value === '') found.push(at)
    else if (Array.isArray(value)) {
        if (!value.length) found.push(at)
        value.forEach((item, index) => empties(item, `${at}[${index}]`, found))
    } else if (typeof value === 'object') {
        if (!Object.keys(value).length) found.push(at)
        for (const [key, item] of Object.entries(value)) empties(item, `${at}.${key}`, found)
    }
    return found
}

const minimal = { entity: { type: 'ProfessionalService', name: 'Example GmbH' } }
const home = { layout: 'pages/default.pug', href: '/index.html', title: 'Home' }
const post = {
    layout: 'pages/post.pug',
    href: '/blog/hello.html',
    title: 'Hello',
    sub_title: 'A first post',
    is_blog_en: true,
    date: new Date(Date.UTC(2026, 9, 1)),
    updatedAt: '2026-10-05T09:00:00Z',
}

describe('the minimal graph', () => {
    it('has the entity and WebSite, matching the ROADMAP goal', () => {
        expect(emit(minimal, home)).toEqual({
            '@context': 'https://schema.org',
            '@graph': [
                {
                    '@id': 'https://example.com/#entity',
                    '@type': 'ProfessionalService',
                    name: 'Example GmbH',
                    url: 'https://example.com/',
                },
                {
                    '@id': 'https://example.com/#website',
                    '@type': 'WebSite',
                    inLanguage: 'en',
                    name: 'Example',
                    publisher: { '@id': 'https://example.com/#entity' },
                    url: 'https://example.com/',
                },
            ],
        })
    })

    it('leaves out what is not set rather than emitting empty values', () => {
        const graph = emit({ entity: { name: 'Example' } }, { href: '/a.html' }, { app: {} })
        expect(empties(graph)).toEqual([])
        expect(node(graph, 'WebSite')).not.toHaveProperty('inLanguage')
        expect(node(graph, 'WebSite')).not.toHaveProperty('name')
        expect(node(graph, 'Organization').name).toBe('Example')
    })

    it('gives the same bytes for the same input', () => {
        const build = createGraphBuilder({ config: normalizeConfig(minimal), site: SITE, app: {} })
        expect(serialize(build(post))).toBe(serialize(build({ ...post })))
    })
})

describe('the entity', () => {
    const full = {
        entity: {
            type: ['ProfessionalService', 'Person'],
            name: { de: 'Beispiel', en: 'Example' },
            url: '/about.html',
            logo: '/img/logo.png',
            image: 'https://cdn.example.org/office.jpg',
            description: { de: 'Webentwicklung', en: 'Web development' },
            email: 'hello@example.com',
            telephone: '+49 30 1234567',
            address: {
                streetAddress: 'Example Street 1',
                postalCode: '10115',
                addressLocality: { de: 'Berlin', en: 'Berlin' },
                addressCountry: 'DE',
            },
            same_as: ['https://github.com/example', 'https://www.linkedin.com/company/example'],
            area_served: [{ de: 'Deutschland', en: 'Germany' }, 'Berlin'],
            opening_hours: ['Mo-Fr 09:00-17:00', 'Sa 10:00-14:00'],
            properties: { founder: { '@type': 'Person', name: 'Jane Doe' }, knowsAbout: ['Pug'] },
        },
    }

    it('maps every typed key to its schema.org property', () => {
        const entity = node(emit(full, { ...home, lang: 'de' }), 'Person')
        expect(entity).toEqual({
            '@id': 'https://example.com/#entity',
            '@type': ['ProfessionalService', 'Person'],
            address: {
                '@type': 'PostalAddress',
                addressCountry: 'DE',
                addressLocality: 'Berlin',
                postalCode: '10115',
                streetAddress: 'Example Street 1',
            },
            areaServed: ['Deutschland', 'Berlin'],
            description: 'Webentwicklung',
            email: 'hello@example.com',
            founder: { '@type': 'Person', name: 'Jane Doe' },
            image: 'https://cdn.example.org/office.jpg',
            knowsAbout: ['Pug'],
            logo: 'https://example.com/img/logo.png',
            name: 'Beispiel',
            openingHoursSpecification: [
                {
                    '@type': 'OpeningHoursSpecification',
                    closes: '17:00:00',
                    dayOfWeek: [
                        'https://schema.org/Monday',
                        'https://schema.org/Tuesday',
                        'https://schema.org/Wednesday',
                        'https://schema.org/Thursday',
                        'https://schema.org/Friday',
                    ],
                    opens: '09:00:00',
                },
                {
                    '@type': 'OpeningHoursSpecification',
                    closes: '14:00:00',
                    dayOfWeek: ['https://schema.org/Saturday'],
                    opens: '10:00:00',
                },
            ],
            sameAs: ['https://github.com/example', 'https://www.linkedin.com/company/example'],
            telephone: '+49 30 1234567',
            url: 'https://example.com/about.html',
        })
    })

    it('resolves per-language values for the page, else for app.lang', () => {
        expect(node(emit(full, { ...home, lang: 'en' }), 'Person').name).toBe('Example')
        expect(node(emit(full, home, { app: { lang: 'de' } }), 'Person').name).toBe('Beispiel')
    })

    it('keeps a one-line address as text and drops one that resolves to nothing', () => {
        const text = emit({ entity: { name: 'X', address: 'Example Street 1, Berlin' } }, home)
        expect(node(text, 'Organization').address).toBe('Example Street 1, Berlin')
        const none = emit({ entity: { name: 'X', address: { addressLocality: { fr: 'Berlin' } } } }, home)
        expect(node(none, 'Organization')).not.toHaveProperty('address')
    })

    it('defaults url to the site URL, under base_path', () => {
        const graph = emit(minimal, home, { site: 'https://example.com/sub' })
        expect(node(graph, 'ProfessionalService').url).toBe('https://example.com/sub/')
        expect(node(graph, 'ProfessionalService')['@id']).toBe('https://example.com/sub/#entity')
        expect(node(graph, 'WebSite').url).toBe('https://example.com/sub/')
    })

    it('never lets properties override a typed key, and warns once per build', () => {
        const onWarning = vi.fn()
        const raw = { entity: { name: 'Real', properties: { '@id': '#x', name: 'Fake', slogan: 'Hi' } } }
        const build = createGraphBuilder({ config: normalizeConfig(raw), site: SITE, onWarning })
        const graphs = [build(home), build(post)].map((graph) => JSON.parse(serialize(graph)))
        for (const graph of graphs) {
            expect(node(graph, 'Organization')).toMatchObject({
                '@id': 'https://example.com/#entity',
                name: 'Real',
                slogan: 'Hi',
            })
        }
        expect(onWarning.mock.calls.map(([message]) => message)).toEqual([
            'config/structured-data.yaml: ignoring entity.properties.@id, set it with the matching entity key instead',
            'config/structured-data.yaml: ignoring entity.properties.name, set it with the matching entity key instead',
        ])
        expect(ENTITY_KEYS).toContain('openingHoursSpecification')
    })

    it('warns once per build about opening hours that do not parse', () => {
        const onWarning = vi.fn()
        const raw = { entity: { name: 'X', opening_hours: ['Mo-Fr 9-17', 'Sa 10:00-14:00'] } }
        const build = createGraphBuilder({ config: normalizeConfig(raw), site: SITE, onWarning })
        build(home)
        const graph = JSON.parse(serialize(build(home)))
        expect(node(graph, 'Organization').openingHoursSpecification).toHaveLength(1)
        expect(onWarning).toHaveBeenCalledExactlyOnceWith(
            'config/structured-data.yaml: ignoring entity.opening_hours "Mo-Fr 9-17", expected e.g. "Mo-Fr 09:00-17:00"',
        )
    })
})

describe('parseOpeningHours', () => {
    const day = (name) => `https://schema.org/${name}`

    it('splits several time ranges into one node each', () => {
        expect(parseOpeningHours('Mo,We 09:00-12:00,13:00-17:30')).toEqual([
            { '@type': 'OpeningHoursSpecification', dayOfWeek: [day('Monday'), day('Wednesday')], opens: '09:00:00', closes: '12:00:00' },
            { '@type': 'OpeningHoursSpecification', dayOfWeek: [day('Monday'), day('Wednesday')], opens: '13:00:00', closes: '17:30:00' },
        ])
    })

    it('wraps a day range over the week end and reads 24:00 as 23:59', () => {
        expect(parseOpeningHours('Sa-Mo 0:00-24:00')).toEqual([
            {
                '@type': 'OpeningHoursSpecification',
                dayOfWeek: [day('Saturday'), day('Sunday'), day('Monday')],
                opens: '00:00:00',
                closes: '23:59:00',
            },
        ])
    })

    it('rejects anything else', () => {
        for (const entry of ['Mo-Fr', '09:00-17:00', 'Mon 09:00-17:00', 'Mo-Fr 09:00', 'Mo-Fr 24:00-25:00', 'Mo-Fr 09:00-17:00 extra', 'Mo-Tu-We 09:00-17:00', 'Mo 09:00-17:00-18:00']) {
            expect(parseOpeningHours(entry), entry).toBeUndefined()
        }
    })
})

describe('the article node', () => {
    it('is added only where the language-specific key is truthy', () => {
        expect(node(emit(minimal, post), 'BlogPosting')).toBeDefined()
        expect(node(emit(minimal, { ...post, is_blog_en: false }), 'BlogPosting')).toBeUndefined()
        expect(node(emit(minimal, { ...post, lang: 'de' }), 'BlogPosting')).toBeUndefined()
        expect(node(emit(minimal, { ...post, lang: 'de', is_blog_de: true }), 'BlogPosting').inLanguage).toBe('de')
        expect(node(emit(minimal, home), 'BlogPosting')).toBeUndefined()
    })

    it('uses app.lang for a page without lang', () => {
        const graph = emit(minimal, post, { app: { lang: 'en' } })
        expect(node(graph, 'BlogPosting').inLanguage).toBe('en')
        expect(node(emit(minimal, post, { app: { lang: 'de' } }), 'BlogPosting')).toBeUndefined()
    })

    it('honours a custom key and type', () => {
        const raw = { ...minimal, articles: { key: 'post', type: 'Article' } }
        expect(node(emit(raw, { ...post, post: true }), 'Article')).toBeDefined()
    })

    it('carries every D6/D7 field, with ids that resolve within the graph', () => {
        const meta = { ...post, image: '/img/hero.jpg', images: { image: { og: { src: '/img/hero-og.jpg' } } } }
        const graph = emit(minimal, meta, { site: 'https://example.com/sub' })
        expect(node(graph, 'BlogPosting')).toEqual({
            '@id': 'https://example.com/sub/blog/hello.html#page',
            '@type': 'BlogPosting',
            author: { '@id': 'https://example.com/sub/#entity' },
            dateModified: '2026-10-05T09:00:00Z',
            datePublished: '2026-10-01T00:00:00Z',
            description: 'A first post',
            headline: 'Hello',
            image: 'https://example.com/sub/img/hero-og.jpg',
            inLanguage: 'en',
            mainEntityOfPage: 'https://example.com/sub/blog/hello.html',
            publisher: { '@id': 'https://example.com/sub/#entity' },
            url: 'https://example.com/sub/blog/hello.html',
        })
        const ids = graph['@graph'].map((item) => item['@id'])
        expect(references(graph).length).toBeGreaterThan(0)
        for (const id of references(graph)) expect(ids).toContain(id)
        expect(empties(graph)).toEqual([])
    })

    it('prefers description over sub_title and falls back to the frontmatter image', () => {
        const article = node(emit(minimal, { ...post, description: 'Desc', image: 'img/hero.jpg' }), 'BlogPosting')
        expect(article.description).toBe('Desc')
        expect(article.image).toBe('https://example.com/img/hero.jpg')
    })

    it('omits what the page does not have', () => {
        const bare = { href: '/blog/x.html', is_blog_en: true, title: '' }
        const article = node(emit(minimal, bare), 'BlogPosting')
        expect(Object.keys(article).sort()).toEqual([
            '@id', '@type', 'author', 'inLanguage', 'mainEntityOfPage', 'publisher', 'url',
        ])
    })

    it('never takes datePublished from createdAt, the file birth time', () => {
        const createdAt = new Date('2026-09-01T10:20:30Z')
        const article = node(emit(minimal, { ...post, date: undefined, updatedAt: undefined, createdAt }), 'BlogPosting')
        expect(article).not.toHaveProperty('datePublished')
        expect(article).not.toHaveProperty('dateModified')
    })

    it('writes an article date with an offset in UTC', () => {
        const article = node(emit(minimal, { ...post, date: '2026-10-01T10:00:00+02:00', updatedAt: '2026-10-05 09:00' }), 'BlogPosting')
        expect(article.datePublished).toBe('2026-10-01T08:00:00Z')
        expect(article.dateModified).toBe('2026-10-05T09:00:00Z')
    })

    it('warns about an unusable date key and tries the next one', () => {
        const onWarning = vi.fn()
        const meta = { ...post, date: 'soon', datePublished: '2026-09-01', published: '2026-08-01' }
        expect(node(emit(minimal, meta, { onWarning }), 'BlogPosting').datePublished).toBe('2026-09-01T00:00:00Z')
        expect(onWarning).toHaveBeenCalledExactlyOnceWith(
            '/blog/hello.html: ignoring date "soon", expected a date like 2026-10-01 or 2026-10-01T09:30:00Z',
        )
    })

    it('takes the fleet date keys in their order', () => {
        const unedited = { ...post, date: undefined, updatedAt: undefined }
        expect(node(emit(minimal, { ...unedited, published: '2026-08-01' }), 'BlogPosting').datePublished)
            .toBe('2026-08-01T00:00:00Z')
        const updates = { updated: '2026-10-07', updatedAt: '2026-10-08', lastmod: '2026-10-09', dateModified: '2026-10-10' }
        expect(node(emit(minimal, { ...post, ...updates }), 'BlogPosting').dateModified).toBe('2026-10-07T00:00:00Z')
        expect(node(emit(minimal, { ...unedited, date: '2026-10-01', dateModified: '2026-10-10' }), 'BlogPosting').dateModified)
            .toBe('2026-10-10T00:00:00Z')
    })

    it('falls back to datePublished for dateModified when no update key gives a date', () => {
        const unedited = { ...post, updatedAt: undefined }
        expect(node(emit(minimal, unedited), 'BlogPosting')).toMatchObject({
            datePublished: '2026-10-01T00:00:00Z',
            dateModified: '2026-10-01T00:00:00Z',
        })
        expect(node(emit(minimal, { ...unedited, lastmod: '2026-10-09' }), 'BlogPosting').dateModified)
            .toBe('2026-10-09T00:00:00Z')
        const onWarning = vi.fn()
        const article = node(emit(minimal, { ...post, updatedAt: 'later' }, { onWarning }), 'BlogPosting')
        expect(article.dateModified).toBe('2026-10-01T00:00:00Z')
        expect(onWarning).toHaveBeenCalledExactlyOnceWith(
            '/blog/hello.html: ignoring updatedAt "later", expected a date like 2026-10-01 or 2026-10-01T09:30:00Z',
        )
    })

    it('leaves both dates out when nothing gives a date', () => {
        const undated = { ...post, date: 'soon', updatedAt: undefined }
        const article = node(emit(minimal, undated), 'BlogPosting')
        expect(article).not.toHaveProperty('datePublished')
        expect(article).not.toHaveProperty('dateModified')
    })

    it('puts no date on a non-article page', () => {
        const graph = emit(minimal, { ...home, date: '2026-10-01', createdAt: new Date() })
        expect(JSON.stringify(graph)).not.toContain('date')
    })
})
