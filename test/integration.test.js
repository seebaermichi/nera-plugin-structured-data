import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import run from '@nera-static/core'
import { NO_ENTITY_HINT } from '../index.js'
import { site } from './helpers.js'

// End to end through core's real pipeline: a throwaway bilingual site in a
// temp dir loads this repo's index.js and @nera-static/plugin-canonical-links
// as local plugins, includes both published views in its layout head, and
// core's `run()` builds it — frontmatter parsing, the hooks, Pug, core's
// beautifier and its base_path rewrite. The JSON-LD is then parsed back out
// of public/**/*.html.

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const canonicalLinks = path.join(repo, 'node_modules/@nera-static/plugin-canonical-links')

const reexport = (file) => `export * from '${pathToFileURL(file).href}'\n`
const page = (frontmatter, body = 'Text.') => `---\n${frontmatter}\n---\n${body}\n`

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

// The site's files, `files` adding or overriding them (`null` removes one).
// The views go where `npm run publish-template` would put them.
function makeSite(files = {}) {
    const all = {
        'package.json': JSON.stringify({ name: 'demo', private: true, type: 'module' }),
        'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com/\n',
        'config/canonical-links.yaml': 'available_languages:\n    - en\n    - de\npage_identifier: slug\n',
        'config/structured-data.yaml': CONFIG,
        'views/layout.pug': LAYOUT,
        'plugins/structured-data/index.js': reexport(path.join(repo, 'index.js')),
        'plugins/canonical-links/index.js': reexport(path.join(canonicalLinks, 'index.js')),
        'pages/index.md': page('title: Home\nlayout: layout.pug\nlang: en\nslug: home'),
        'pages/blog/first.md': page(
            'title: First post\nlayout: layout.pug\nslug: first\nis_blog_en: true\n' +
                'date: 2026-10-01\ndescription: The first one',
        ),
        'pages/blog/tricky.md': page(
            'title: "A </script><!-- & B"\nlayout: layout.pug\nis_blog_en: true\ndate: 2026-10-03',
        ),
        'pages/private.md': page('title: Private\nlayout: layout.pug\nstructured_data: false'),
        'pages/fragment.md': page('title: No layout, never rendered'),
        'pages/de/index.md': page('title: Start\nlayout: layout.pug\nlang: de\nslug: home'),
        'pages/de/blog/erster.md': page(
            'title: Erster Beitrag\nlayout: layout.pug\nlang: de\nslug: first\nis_blog_de: true\n' +
                'date: 2026-10-02\nimage: /img/erster.png',
        ),
        ...files,
    }
    const root = site(Object.fromEntries(Object.entries(all).filter(([, content]) => content !== null)))
    fs.cpSync(path.join(repo, 'views'), path.join(root, 'views/vendor/plugin-structured-data'), { recursive: true })
    fs.cpSync(path.join(canonicalLinks, 'views'), path.join(root, 'views/vendor/plugin-canonical-links'), {
        recursive: true,
    })
    return root
}

// Builds from inside `root` the way `nera build` does; returns every
// console.warn line. The cwd is restored even when the build throws.
async function build(root) {
    const prev = process.cwd()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
        process.chdir(root)
        await run({
            folders: {
                config: path.join(root, 'config'),
                pages: path.join(root, 'pages'),
                views: path.join(root, 'views'),
                assets: path.join(root, 'assets'),
                dist: path.join(root, 'public'),
                plugins: path.join(root, 'plugins'),
            },
        })
        return warn.mock.calls.map((call) => call.join(' '))
    } finally {
        process.chdir(prev)
        log.mockRestore()
        warn.mockRestore()
    }
}

// Every built page, keyed by its path under public/ ('de/index.html').
function readPages(root) {
    const dist = path.join(root, 'public')
    return Object.fromEntries(
        fs
            .readdirSync(dist, { recursive: true })
            .filter((file) => file.endsWith('.html'))
            .sort()
            .map((file) => [file.split(path.sep).join('/'), fs.readFileSync(path.join(dist, file), 'utf-8')]),
    )
}

const SCRIPT = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g

const scripts = (html) => [...html.matchAll(SCRIPT)].map((match) => match[1])
const graphOf = (html) => JSON.parse(scripts(html)[0])['@graph']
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
        root = makeSite()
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
            expect(scripts(html), file).toHaveLength(expected)
            expect(scripts(head(html)), file).toHaveLength(expected)
            if (expected) expect(() => JSON.parse(scripts(html)[0]), file).not.toThrow()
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
        expect(scripts(html)[0]).not.toMatch(/[<>&]/)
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
        const without = makeSite({ 'config/structured-data.yaml': null })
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

describe('a site deployed under base_path', () => {
    let pages

    beforeAll(async () => {
        const root = makeSite({
            'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com\nbase_path: /sub/\n',
        })
        expect(await build(root)).toEqual([])
        pages = readPages(root)
    }, 60_000)

    it('has /sub exactly once in every URL, untouched by core\'s rewrite', () => {
        for (const [file, html] of Object.entries(pages)) {
            if (file === 'private.html') continue
            const urls = strings(JSON.parse(scripts(html)[0])).filter((value) => value.startsWith('http'))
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
        const root = makeSite({
            'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com\nbase_path: /sub/\n',
            'config/structured-data.yaml': `${CONFIG}breadcrumbs: true\n`,
            'pages/de/blog/index.md': page('title: Blog\nlayout: layout.pug\nlang: de\nslug: blog'),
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

describe('a site without config/structured-data.yaml', () => {
    let warnings
    let pages

    beforeAll(async () => {
        const root = makeSite({ 'config/structured-data.yaml': null })
        warnings = await build(root)
        pages = readPages(root)
    }, 60_000)

    it('builds without warnings', () => {
        expect(warnings).toEqual([])
    })

    it('names an Organization after app.name', () => {
        expect(scripts(pages['index.html'])).toHaveLength(1)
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
        const root = makeSite({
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
