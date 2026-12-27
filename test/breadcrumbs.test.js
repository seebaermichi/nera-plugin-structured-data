import { pageLang } from '@nera-static/plugin-utils/lang'
import { describe, expect, it } from 'vitest'
import { ancestorIndexes, breadcrumbsId, createBreadcrumbs } from '../src/breadcrumbs.js'
import { normalizeConfig } from '../src/config.js'
import { createGraphBuilder } from '../src/graph.js'
import { serialize } from '../src/serialize.js'

const SITE = 'https://example.com'
const LAYOUT = 'pages/default.pug'

const pageData = (href, extra = {}) => ({ content: '', meta: { layout: LAYOUT, href, ...extra } })

// A bilingual site: English at the root, German under /de/.
const PAGES = [
    pageData('/index.html', { title: 'Home', lang: 'en' }),
    pageData('/blog/index.html', { title: 'Blog', lang: 'en' }),
    pageData('/blog/hello.html', { title: 'Hello', lang: 'en' }),
    pageData('/de/index.html', { title: 'Start', lang: 'de' }),
    pageData('/de/blog/index.html', { title: 'Blog DE', lang: 'de' }),
    pageData('/de/blog/2026/erster.html', { title: 'Erster', lang: 'de' }),
]

const trailOf = (node) => node?.itemListElement.map(({ name, item }) => [name, item])

function crumbs(meta, { pagesData = PAGES, site = SITE, app = { lang: 'en' } } = {}) {
    const build = createBreadcrumbs({ pagesData, site, app })
    return build(meta, pageLang(meta, app, null))
}

describe('ancestorIndexes', () => {
    it('lists the index of every directory, shallowest first', () => {
        expect(ancestorIndexes('/de/blog/post.html')).toEqual([
            '/index.html',
            '/de/index.html',
            '/de/blog/index.html',
        ])
        expect(ancestorIndexes('/index.html')).toEqual(['/index.html'])
        expect(ancestorIndexes('/about.html')).toEqual(['/index.html'])
    })
})

describe('createBreadcrumbs', () => {
    it('orders the trail by depth, the page itself last, with positions from 1', () => {
        const node = crumbs({ href: '/blog/hello.html', title: 'Hello', lang: 'en' })
        expect(node).toEqual({
            '@id': 'https://example.com/blog/hello.html#breadcrumbs',
            '@type': 'BreadcrumbList',
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/index.html' },
                { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://example.com/blog/index.html' },
                { '@type': 'ListItem', position: 3, name: 'Hello', item: 'https://example.com/blog/hello.html' },
            ],
        })
        expect(breadcrumbsId('https://example.com/x.html')).toBe('https://example.com/x.html#breadcrumbs')
    })

    it('has the same entries with short_index_urls, the index pages under their folder', () => {
        const meta = { href: '/de/blog/2026/erster.html', title: 'Erster', lang: 'de' }
        const long = crumbs(meta)
        const short = crumbs(meta, { app: { lang: 'en', short_index_urls: true } })
        expect(trailOf(short)).toEqual([
            ['Start', 'https://example.com/de/'],
            ['Blog DE', 'https://example.com/de/blog/'],
            ['Erster', 'https://example.com/de/blog/2026/erster.html'],
        ])
        expect(short.itemListElement.map(({ name, position }) => [name, position]))
            .toEqual(long.itemListElement.map(({ name, position }) => [name, position]))
        expect(short['@id']).toBe(long['@id'])
    })

    it('names an index page\'s own trail by its folder with short_index_urls', () => {
        const node = crumbs({ href: '/blog/index.html', title: 'Blog', lang: 'en' }, {
            app: { lang: 'en', short_index_urls: true },
        })
        expect(node['@id']).toBe('https://example.com/blog/#breadcrumbs')
        expect(trailOf(node)).toEqual([
            ['Home', 'https://example.com/'],
            ['Blog', 'https://example.com/blog/'],
        ])
    })

    it('skips a missing level', () => {
        // /de/blog/2026/ has no index page.
        expect(trailOf(crumbs({ href: '/de/blog/2026/erster.html', title: 'Erster', lang: 'de' }))).toEqual([
            ['Start', 'https://example.com/de/index.html'],
            ['Blog DE', 'https://example.com/de/blog/index.html'],
            ['Erster', 'https://example.com/de/blog/2026/erster.html'],
        ])
    })

    it('starts a German trail at /de/index.html, skipping the English root', () => {
        const node = crumbs({ href: '/de/blog/index.html', title: 'Blog DE', lang: 'de' })
        expect(node.itemListElement[0].item).toBe('https://example.com/de/index.html')
        expect(trailOf(node)).toHaveLength(2)
    })

    it('lists an index page itself only once', () => {
        expect(trailOf(crumbs({ href: '/blog/index.html', title: 'Blog', lang: 'en' }))).toEqual([
            ['Home', 'https://example.com/index.html'],
            ['Blog', 'https://example.com/blog/index.html'],
        ])
    })

    it('emits nothing for a single-item trail', () => {
        expect(crumbs({ href: '/index.html', title: 'Home', lang: 'en' })).toBeUndefined()
        expect(crumbs({ href: '/de/index.html', title: 'Start', lang: 'de' })).toBeUndefined()
        expect(crumbs({ href: '/about.html', title: 'About' }, { pagesData: [] })).toBeUndefined()
    })

    it('skips an ancestor without a title or without a layout', () => {
        const pagesData = [
            pageData('/index.html', { title: 'Home' }),
            pageData('/a/index.html', { title: '  ' }),
            { content: '', meta: { href: '/a/b/index.html', title: 'Not rendered' } },
        ]
        expect(trailOf(crumbs({ href: '/a/b/c.html', title: 'C' }, { pagesData }))).toEqual([
            ['Home', 'https://example.com/index.html'],
            ['C', 'https://example.com/a/b/c.html'],
        ])
    })

    it('emits nothing for a page without a title', () => {
        expect(crumbs({ href: '/blog/untitled.html', lang: 'en' })).toBeUndefined()
    })

    it('takes the site language for pages without lang', () => {
        const pagesData = [pageData('/index.html', { title: 'Home' }), pageData('/de/index.html', { title: 'Start', lang: 'de' })]
        expect(trailOf(crumbs({ href: '/de/x.html', title: 'X' }, { pagesData }))).toEqual([
            ['Home', 'https://example.com/index.html'],
            ['X', 'https://example.com/de/x.html'],
        ])
    })

    it('trims an ancestor\'s lang and treats a blank one as absent', () => {
        const pagesData = [
            pageData('/index.html', { title: 'Home', lang: '  ' }),
            pageData('/de/index.html', { title: 'Start', lang: ' de ' }),
        ]
        expect(trailOf(crumbs({ href: '/de/x.html', title: 'X', lang: 'de' }, { pagesData }))).toEqual([
            ['Start', 'https://example.com/de/index.html'],
            ['X', 'https://example.com/de/x.html'],
        ])
        expect(trailOf(crumbs({ href: '/x/y.html', title: 'Y' }, { pagesData }))).toEqual([
            ['Home', 'https://example.com/index.html'],
            ['Y', 'https://example.com/x/y.html'],
        ])
    })

    it('puts base_path into every item exactly once', () => {
        const node = crumbs({ href: '/blog/hello.html', title: 'Hello', lang: 'en' }, { site: `${SITE}/sub` })
        for (const { item } of node.itemListElement) {
            expect(item).toMatch(/^https:\/\/example\.com\/sub\/[^/]/)
            expect(item).not.toContain('/sub/sub')
        }
        expect(node['@id']).toBe('https://example.com/sub/blog/hello.html#breadcrumbs')
    })
})

describe('the graph with breadcrumbs', () => {
    const minimal = { entity: { name: 'Example' } }
    const emit = (raw, meta, app = { lang: 'en' }) => {
        const build = createGraphBuilder({
            config: normalizeConfig(raw),
            site: SITE,
            app,
            pagesData: PAGES,
        })
        return JSON.parse(serialize(build(meta)))['@graph']
    }
    const meta = PAGES[2].meta

    it('is off by default', () => {
        expect(emit(minimal, meta).map((node) => node['@type'])).toEqual(['Organization', 'WebSite'])
    })

    it('adds one BreadcrumbList with breadcrumbs: true', () => {
        const graph = emit({ ...minimal, breadcrumbs: true }, meta)
        expect(graph.filter((node) => node['@type'] === 'BreadcrumbList')).toHaveLength(1)
        expect(graph.at(-1)['@id']).toBe('https://example.com/blog/hello.html#breadcrumbs')
    })

    it('takes a padded page lang trimmed, for inLanguage and the trail', () => {
        const graph = emit({ ...minimal, breadcrumbs: true }, { ...PAGES[5].meta, lang: ' de ' })
        expect(graph.find((node) => node['@type'] === 'WebSite').inLanguage).toBe('de')
        expect(trailOf(graph.at(-1))[0]).toEqual(['Start', 'https://example.com/de/index.html'])
    })

    it('treats a blank page lang as absent', () => {
        const website = (graph) => graph.find((node) => node['@type'] === 'WebSite')
        expect(website(emit(minimal, { ...meta, lang: '  ' })).inLanguage).toBe('en')
        expect(website(emit(minimal, { ...meta, lang: '  ' }, { lang: ' ' }))).not.toHaveProperty('inLanguage')
    })

    it('is dropped with structured_data: false', () => {
        const build = createGraphBuilder({
            config: normalizeConfig({ ...minimal, breadcrumbs: true }),
            site: SITE,
            pagesData: PAGES,
        })
        expect(build({ ...meta, structured_data: false })).toBeUndefined()
    })
})
