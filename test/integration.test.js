import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, jsonLd, makeSite, pages as builtPages } from '@nera-static/test-utils'
import { NO_ENTITY_HINT } from '../src/config.js'

// End to end through core's real pipeline: a throwaway bilingual site in a
// temp dir loads this repo's index.js and @nera-static/plugin-canonical-links
// as local plugins, includes both published views in its layout head, and
// core's `run()` builds it — frontmatter parsing, the hooks, Pug, core's
// beautifier and its base_path rewrite. The JSON-LD is then parsed back out
// of public/**/*.html.

const repo = path.resolve(import.meta.dirname, '..')
const canonicalLinks = path.join(repo, 'node_modules/@nera-static/plugin-canonical-links')

const markdown = (frontmatter, body = 'Text.') => `---\n${frontmatter}\n---\n${body}\n`

const LAYOUT = [
    'doctype html',
    'html',
    '  head',
    '    title= meta.title',
    '    include /vendor/plugin-canonical-links/index',
    '    include /vendor/plugin-structured-data/index',
    '  body',
    '    main!= content',
    '',
].join('\n')

const CONFIG = [
    'entity:',
    '    type: ProfessionalService',
    '    name: Example GmbH',
    '    logo: /img/logo.png',
    '    description:',
    '        en: Web development',
    '        de: Webentwicklung',
    '    properties:',
    '        founder:',
    '            \'@type\': Person',
    '            name: Jane Doe',
    '',
].join('\n')

/**
 * The bilingual test site on top of `makeSite`'s package.json, app.yaml
 * (`name: Demo`, `lang: en`, origin https://example.com/) and layout, with
 * this plugin and canonical-links as local plugins and both views where
 * `npm run publish-template` would put them.
 *
 * @param {Record<string, string | null>} [files] relative path -> content, `null` removes one
 * @returns {string} the site root
 */
function makeStructuredSite(files = {}) {
    const root = makeSite({
        plugins: {
            'structured-data': path.join(repo, 'index.js'),
            'canonical-links': path.join(canonicalLinks, 'index.js'),
        },
        files: {
            'config/canonical-links.yaml': 'available_languages:\n    - en\n    - de\npage_identifier: slug\n',
            'config/structured-data.yaml': CONFIG,
            'views/layout.pug': LAYOUT,
            'pages/index.md': markdown('title: Home\nlayout: layout.pug\nlang: en\nslug: home'),
            'pages/blog/first.md': markdown(
                'title: First post\nlayout: layout.pug\nslug: first\nis_blog_en: true\n' +
                    'date: 2026-10-01\ndescription: The first one',
            ),
            'pages/blog/tricky.md': markdown(
                'title: "A </script><!-- & B"\nlayout: layout.pug\nis_blog_en: true\ndate: 2026-10-03',
            ),
            'pages/private.md': markdown('title: Private\nlayout: layout.pug\nstructured_data: false'),
            'pages/fragment.md': markdown('title: No layout, never rendered'),
            'pages/de/index.md': markdown('title: Start\nlayout: layout.pug\nlang: de\nslug: home'),
            'pages/de/blog/erster.md': markdown(
                'title: Erster Beitrag\nlayout: layout.pug\nlang: de\nslug: first\nis_blog_de: true\n' +
                    'date: 2026-10-02\nimage: /img/erster.png',
            ),
            ...files,
        },
    })
    fs.cpSync(path.join(repo, 'views'), path.join(root, 'views/vendor/plugin-structured-data'), { recursive: true })
    fs.cpSync(path.join(canonicalLinks, 'views'), path.join(root, 'views/vendor/plugin-canonical-links'), {
        recursive: true,
    })
    return root
}

/** Builds the site and returns its console.warn lines. */
const build = async (root) => (await buildSite(root)).warnings

// Every built page, keyed by its path under public/ ('de/index.html').
const readPages = (root) =>
    Object.fromEntries(builtPages(path.join(root, 'public')).map(({ file, html }) => [file, html]))

const SCRIPT = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g

// The raw text of every JSON-LD block, before parsing: what the escaping test reads.
const rawScripts = (html) => [...html.matchAll(SCRIPT)].map((match) => match[1])
const graphOf = (html) => jsonLd(html)[0]['@graph']
const byType = (graph, type) => graph.find((node) => node['@type'] === type)
const canonical = (html) => /<link href="([^"]*)" rel="canonical">/.exec(html)?.[1]
const head = (html) => html.slice(html.indexOf('<head>'), html.indexOf('</head>'))

// Every string anywhere in a JSON value.
const strings = (value) =>
    typeof value === 'string'
        ? [value]
        : value && typeof value === 'object'
            ? Object.values(value).flatMap(strings)
            : []

describe('a bilingual site with config/structured-data.yaml', () => {
    let root
    let warnings
    let pages

    beforeAll(async () => {
        root = makeStructuredSite()
        warnings = await build(root)
        pages = readPages(root)
    }, 60_000)

    it('builds without warnings and renders only pages with a layout', () => {
        expect(warnings).toEqual([])
        expect(Object.keys(pages)).toEqual([
            'blog/first.html',
            'blog/tricky.html',
            'de/blog/erster.html',
            'de/index.html',
            'index.html',
            'private.html',
        ])
    })

    it('puts exactly one parseable JSON-LD block in the head of every page but the opted-out one', () => {
        for (const [file, html] of Object.entries(pages)) {
            const expected = file === 'private.html' ? 0 : 1
            expect(rawScripts(html), file).toHaveLength(expected)
            expect(rawScripts(head(html)), file).toHaveLength(expected)
            expect(jsonLd(html), file).toHaveLength(expected)
        }
    })

    it('gives a normal page the entity and the WebSite, nothing else', () => {
        const graph = graphOf(pages['index.html'])
        expect(graph.map((node) => node['@type'])).toEqual(['ProfessionalService', 'WebSite'])
        expect(graph[0]).toMatchObject({
            '@id': 'https://example.com/#entity',
            name: 'Example GmbH',
            url: 'https://example.com/',
            logo: 'https://example.com/img/logo.png',
            description: 'Web development',
            founder: { '@type': 'Person', name: 'Jane Doe' },
        })
        expect(graph[1]).toEqual({
            '@id': 'https://example.com/#website',
            '@type': 'WebSite',
            inLanguage: 'en',
            name: 'Demo',
            publisher: { '@id': 'https://example.com/#entity' },
            url: 'https://example.com/',
        })
    })

    it('adds a BlogPosting to the English post, its URL equal to the canonical link', () => {
        const html = pages['blog/first.html']
        const post = byType(graphOf(html), 'BlogPosting')
        expect(post).toEqual({
            '@id': 'https://example.com/blog/first.html#page',
            '@type': 'BlogPosting',
            author: { '@id': 'https://example.com/#entity' },
            dateModified: '2026-10-01T00:00:00Z',
            datePublished: '2026-10-01T00:00:00Z',
            description: 'The first one',
            headline: 'First post',
            inLanguage: 'en',
            mainEntityOfPage: 'https://example.com/blog/first.html',
            publisher: { '@id': 'https://example.com/#entity' },
            url: 'https://example.com/blog/first.html',
        })
        expect(post.mainEntityOfPage).toBe(canonical(html))
    })

    it('keeps a headline with </script> inside the script element, through core\'s beautifier', () => {
        const html = pages['blog/tricky.html']
        expect(rawScripts(html)[0]).not.toMatch(/[<>&]/)
        expect(byType(graphOf(html), 'BlogPosting').headline).toBe('A </script><!-- & B')
    })

    it('builds the German pages in German, matched by is_blog_de', () => {
        const graph = graphOf(pages['de/blog/erster.html'])
        expect(byType(graph, 'ProfessionalService').description).toBe('Webentwicklung')
        expect(byType(graph, 'WebSite').inLanguage).toBe('de')
        expect(byType(graph, 'BlogPosting')).toMatchObject({
            inLanguage: 'de',
            datePublished: '2026-10-02T00:00:00Z',
            image: 'https://example.com/img/erster.png',
            mainEntityOfPage: canonical(pages['de/blog/erster.html']),
        })
        expect(byType(graphOf(pages['de/index.html']), 'WebSite').inLanguage).toBe('de')
    })

    it('leaves the canonical and alternate links exactly as without the plugin', async () => {
        const without = makeStructuredSite({ 'config/structured-data.yaml': null })
        await build(without)
        const plain = readPages(without)
        for (const [file, html] of Object.entries(pages)) {
            expect(head(html).replace(SCRIPT, '').replace(/\n\s*\n/g, '\n'), file).toBe(
                // The config-less build emits JSON-LD too (entity named after app.name).
                head(plain[file]).replace(SCRIPT, '').replace(/\n\s*\n/g, '\n'),
            )
            expect(head(html), file).toContain('rel="canonical"')
        }
        expect(head(pages['de/index.html'])).toContain(
            '<link href="https://example.com/index.html" hreflang="en" rel="alternate">',
        )
    }, 60_000)

    it('writes byte-identical pages on a second build', async () => {
        expect(await build(root)).toEqual([])
        expect(readPages(root)).toEqual(pages)
    }, 60_000)
})

describe('a site with a non-ASCII href and a padded origin', () => {
    let pages

    beforeAll(async () => {
        const root = makeStructuredSite({
            'config/app.yaml': 'name: Demo\nlang: en\norigin: \' https://example.com/ \'\n',
            'pages/blog/über uns.md': markdown('title: Über uns\nlayout: layout.pug\nis_blog_en: true\ndate: 2026-10-04'),
        })
        expect(await build(root)).toEqual([])
        pages = readPages(root)
    }, 60_000)

    // The sitemap's <loc> (joinUrl), not canonical-links 2.2.4, which still
    // joins the href unencoded: D4 of the plan, its own issue.
    it('percent-encodes the page URL like the sitemap, from the trimmed origin', () => {
        const encoded = 'https://example.com/blog/%C3%BCber%20uns.html'
        const graph = graphOf(pages['blog/über uns.html'])
        expect(byType(graph, 'BlogPosting')).toMatchObject({
            '@id': `${encoded}#page`,
            url: encoded,
            mainEntityOfPage: encoded,
        })
        expect(byType(graph, 'WebSite')['@id']).toBe('https://example.com/#website')
    })
})

describe('a site deployed under base_path', () => {
    let pages

    beforeAll(async () => {
        const root = makeStructuredSite({
            'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com\nbase_path: /sub/\n',
        })
        expect(await build(root)).toEqual([])
        pages = readPages(root)
    }, 60_000)

    it('has /sub exactly once in every URL, untouched by core\'s rewrite', () => {
        for (const [file, html] of Object.entries(pages)) {
            if (file === 'private.html') continue
            const urls = strings(jsonLd(html)[0]).filter((value) => value.startsWith('http'))
            expect(urls.length, file).toBeGreaterThan(0)
            for (const url of urls) {
                if (url === 'https://schema.org') continue
                expect(url, file).toMatch(/^https:\/\/example\.com\/sub\//)
                expect(url, file).not.toContain('/sub/sub')
            }
        }
    })

    it('matches canonical-links for every article', () => {
        for (const file of ['blog/first.html', 'de/blog/erster.html']) {
            const post = byType(graphOf(pages[file]), 'BlogPosting')
            expect(post.mainEntityOfPage).toBe(`https://example.com/sub/${file}`)
            expect(post.mainEntityOfPage).toBe(canonical(pages[file]))
        }
    })
})

describe('a site with breadcrumbs: true under base_path', () => {
    let pages

    beforeAll(async () => {
        const root = makeStructuredSite({
            'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com\nbase_path: /sub/\n',
            'config/structured-data.yaml': `${CONFIG}breadcrumbs: true\n`,
            'pages/de/blog/index.md': markdown('title: Blog\nlayout: layout.pug\nlang: de\nslug: blog'),
        })
        expect(await build(root)).toEqual([])
        pages = readPages(root)
    }, 60_000)

    const trailOf = (html) => byType(graphOf(html), 'BreadcrumbList')

    it('gives the nested German post one trail from the German root, /sub in every URL once', () => {
        const html = pages['de/blog/erster.html']
        expect(graphOf(html).filter((node) => node['@type'] === 'BreadcrumbList')).toHaveLength(1)
        expect(trailOf(html)).toEqual({
            '@id': 'https://example.com/sub/de/blog/erster.html#breadcrumbs',
            '@type': 'BreadcrumbList',
            itemListElement: [
                {
                    '@type': 'ListItem',
                    item: 'https://example.com/sub/de/index.html',
                    name: 'Start',
                    position: 1,
                },
                {
                    '@type': 'ListItem',
                    item: 'https://example.com/sub/de/blog/index.html',
                    name: 'Blog',
                    position: 2,
                },
                {
                    '@type': 'ListItem',
                    item: 'https://example.com/sub/de/blog/erster.html',
                    name: 'Erster Beitrag',
                    position: 3,
                },
            ],
        })
        expect(trailOf(html).itemListElement.at(-1).item).toBe(canonical(html))
    })

    it('skips the missing /blog/ level and leaves single-item trails out', () => {
        expect(trailOf(pages['blog/first.html']).itemListElement.map((item) => item.name)).toEqual([
            'Home',
            'First post',
        ])
        expect(trailOf(pages['index.html'])).toBeUndefined()
        expect(trailOf(pages['de/index.html'])).toBeUndefined()
    })
})

describe('a site with short_index_urls: true under base_path', () => {
    const APP = 'name: Demo\nlang: en\norigin: https://example.com\nbase_path: /sub/\n'
    const files = {
        'config/structured-data.yaml': `${CONFIG}breadcrumbs: true\n`,
        'pages/de/blog/index.md': markdown(
            'title: Blog\nlayout: layout.pug\nlang: de\nslug: blog\nevent:\n    startDate: 2026-12-03T19:00:00+01:00',
        ),
        'pages/myindex.md': markdown('title: Not an index\nlayout: layout.pug\nis_blog_en: true\ndate: 2026-10-04'),
    }
    let long
    let short

    beforeAll(async () => {
        const without = makeStructuredSite({ ...files, 'config/app.yaml': APP })
        const withKey = makeStructuredSite({ ...files, 'config/app.yaml': `${APP}short_index_urls: true\n` })
        expect(await build(without)).toEqual([])
        expect(await build(withKey)).toEqual([])
        long = readPages(without)
        short = readPages(withKey)
    }, 60_000)

    const blocks = (html) => rawScripts(html).join('\n')

    it('names index pages by their folder in url, every @id and the breadcrumb items', () => {
        const graph = graphOf(short['de/blog/index.html'])
        expect(graph.find((node) => node['@id']?.endsWith('#page'))).toBeUndefined()
        expect(byType(graph, 'Event')).toMatchObject({
            '@id': 'https://example.com/sub/de/blog/#event',
            url: 'https://example.com/sub/de/blog/',
        })
        expect(byType(graph, 'BreadcrumbList')).toMatchObject({
            '@id': 'https://example.com/sub/de/blog/#breadcrumbs',
            itemListElement: [
                { position: 1, name: 'Start', item: 'https://example.com/sub/de/' },
                { position: 2, name: 'Blog', item: 'https://example.com/sub/de/blog/' },
            ],
        })
        expect(byType(graphOf(short['de/blog/erster.html']), 'BreadcrumbList').itemListElement.map(({ item }) => item))
            .toEqual([
                'https://example.com/sub/de/',
                'https://example.com/sub/de/blog/',
                'https://example.com/sub/de/blog/erster.html',
            ])
    })

    it('differs from the build without the key only by /index.html in the JSON-LD', () => {
        expect(Object.keys(short)).toEqual(Object.keys(long))
        for (const [file, html] of Object.entries(long)) {
            expect(blocks(short[file]), file).toBe(blocks(html).replaceAll('/index.html', '/'))
        }
        expect(strings(Object.values(short).flatMap(jsonLd)).filter((text) => text.includes('/index.html'))).toEqual([])
    })

    it('leaves /myindex.html and a post as they are', () => {
        expect(byType(graphOf(short['myindex.html']), 'BlogPosting').url).toBe('https://example.com/sub/myindex.html')
        expect(blocks(short['blog/first.html'])).toContain('"https://example.com/sub/blog/first.html"')
    })
})

describe('a site without config/structured-data.yaml', () => {
    let warnings
    let pages

    beforeAll(async () => {
        const root = makeStructuredSite({ 'config/structured-data.yaml': null })
        warnings = await build(root)
        pages = readPages(root)
    }, 60_000)

    it('builds without warnings', () => {
        expect(warnings).toEqual([])
    })

    it('names an Organization after app.name', () => {
        expect(jsonLd(pages['index.html'])).toHaveLength(1)
        const graph = graphOf(pages['index.html'])
        expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebSite'])
        expect(graph[0].name).toBe('Demo')
        expect(graph[1].name).toBe('Demo')
    })
})

describe('a site without config/structured-data.yaml and without app.name', () => {
    let warnings
    let pages

    beforeAll(async () => {
        const root = makeStructuredSite({
            'config/structured-data.yaml': null,
            'config/app.yaml': 'lang: en\norigin: https://example.com/\n',
        })
        warnings = await build(root)
        pages = readPages(root)
    }, 60_000)

    it('prints the hint once', () => {
        expect(warnings).toEqual([`⚠️ plugin-structured-data: ${NO_ENTITY_HINT}`])
    })

    it('emits no JSON-LD and no undefined anywhere', () => {
        for (const [file, html] of Object.entries(pages)) {
            expect(html, file).not.toContain('application/ld+json')
            expect(html, file).not.toContain('undefined')
        }
    })
})
