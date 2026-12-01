import { beforeEach, describe, expect, it } from 'vitest'
import { captureConsole, useSiteCwd } from '@nera-static/test-utils'
import * as plugin from '../index.js'
import { NO_ENTITY_HINT, NO_ORIGIN_HINT } from '../src/config.js'

let warnings
beforeEach(() => {
    warnings = captureConsole('warn')
})

// Runs the hook with the given site files as the working directory.
function run(files, { app = { lang: 'en', name: 'Example' }, pagesData } = {}) {
    useSiteCwd(files)
    return plugin.getMetaData({ app, pagesData })
}

const CONFIG = 'entity:\n    type: ProfessionalService\n    name: Example GmbH\n'
const samplePages = () => [
    { content: '<p>Home</p>', meta: { layout: 'pages/default.pug', href: '/index.html' } },
    { content: '<p>Post</p>', meta: { layout: 'pages/post.pug', href: '/blog/a.html', title: 'A', is_blog_en: true, date: '2026-10-01' } },
    { content: 'fragment', meta: { href: '/partials/x.html' } },
]

describe('plugin hooks', () => {
    it('exports a synchronous getMetaData and nothing else', () => {
        expect(Object.keys(plugin)).toEqual(['getMetaData'])
        expect(plugin.getMetaData.constructor.name).toBe('Function')
    })

    it('returns an empty array for a site without pages', () => {
        expect(run({ 'config/structured-data.yaml': CONFIG }, { app: { origin: 'https://example.com' }, pagesData: [] })).toEqual([])
    })
})

describe('getMetaData', () => {
    const app = { lang: 'en', name: 'Example', origin: 'https://example.com/' }

    it('sets meta.structuredData on every page with a layout', () => {
        const input = samplePages()
        const result = run({ 'config/structured-data.yaml': CONFIG }, { app, pagesData: input })
        expect(Array.isArray(result)).toBe(true)
        expect(result).toHaveLength(3)

        const [home, post, fragment] = result
        expect(home.content).toBe('<p>Home</p>')
        const homeGraph = JSON.parse(home.meta.structuredData)['@graph']
        expect(homeGraph.map((node) => node['@type'])).toEqual(['ProfessionalService', 'WebSite'])
        expect(homeGraph[0]['@id']).toBe('https://example.com/#entity')

        const postGraph = JSON.parse(post.meta.structuredData)['@graph']
        expect(postGraph[2]).toMatchObject({
            '@type': 'BlogPosting',
            datePublished: '2026-10-01T00:00:00Z',
            mainEntityOfPage: 'https://example.com/blog/a.html',
        })

        expect(fragment).toBe(input[2])
        expect(fragment.meta).not.toHaveProperty('structuredData')
        expect(input[0].meta).not.toHaveProperty('structuredData')
        expect(warnings()).toEqual([])
    })

    it('stores an escaped string', () => {
        const config = 'entity:\n    name: "</script><!-- A & B"\n'
        const [home] = run({ 'config/structured-data.yaml': config }, { app, pagesData: samplePages() })
        expect(typeof home.meta.structuredData).toBe('string')
        expect(home.meta.structuredData).not.toMatch(/[<>&]/)
        expect(JSON.parse(home.meta.structuredData)['@graph'][0].name).toBe('</script><!-- A & B')
    })

    it('honours base_path and the canonical-links origin', () => {
        const files = {
            'config/structured-data.yaml': CONFIG,
            'config/canonical-links.yaml': 'app_origin: https://example.org\n',
        }
        const [, post] = run(files, { app: { lang: 'en', basePath: '/sub' }, pagesData: samplePages() })
        const graph = JSON.parse(post.meta.structuredData)['@graph']
        expect(graph[0]['@id']).toBe('https://example.org/sub/#entity')
        expect(graph[2].url).toBe('https://example.org/sub/blog/a.html')
    })

    it.each([
        ['no config file', {}],
        ['a config without entity.name', { 'config/structured-data.yaml': 'entity:\n    type: Person\n' }],
        ['an empty config', { 'config/structured-data.yaml': '# all commented out\n' }],
    ])('warns once and leaves the pages unchanged with %s and no app.name', (_, files) => {
        const input = samplePages()
        const result = run(files, { app: { ...app, name: undefined }, pagesData: input })
        expect(result).toBe(input)
        expect(result).toEqual(samplePages())
        expect(warnings()).toEqual([`⚠️ plugin-structured-data: ${NO_ENTITY_HINT}`])
    })

    it.each([
        ['no config file', {}],
        ['a config without entity.name', { 'config/structured-data.yaml': 'entity:\n    type: Person\n' }],
    ])('names the entity after app.name with %s', (_, files) => {
        const [home] = run(files, { app, pagesData: samplePages() })
        const [entity, website] = JSON.parse(home.meta.structuredData)['@graph']
        expect(entity.name).toBe('Example')
        expect(website.name).toBe('Example')
        expect(warnings()).toEqual([])
    })

    it('prefers entity.name over app.name', () => {
        const [home] = run({ 'config/structured-data.yaml': CONFIG }, { app, pagesData: samplePages() })
        const [entity, website] = JSON.parse(home.meta.structuredData)['@graph']
        expect(entity.name).toBe('Example GmbH')
        expect(website.name).toBe('Example')
    })

    it('warns once and leaves the pages unchanged without an origin', () => {
        const input = samplePages()
        const result = run({ 'config/structured-data.yaml': CONFIG }, { app: { lang: 'en' }, pagesData: input })
        expect(result).toBe(input)
        expect(result).toEqual(samplePages())
        expect(warnings()).toEqual([`⚠️ plugin-structured-data: ${NO_ORIGIN_HINT}`])
    })

    it('warns once per build, not per page, about a config problem', () => {
        const config = `${CONFIG}    opening_hours: always\n`
        run({ 'config/structured-data.yaml': config }, { app, pagesData: [...samplePages(), ...samplePages()] })
        expect(warnings()).toHaveLength(1)
        expect(warnings()[0]).toContain('entity.opening_hours "always"')
    })

    it('honours app.folders.config', () => {
        const [home] = run(
            { 'conf/structured-data.yaml': CONFIG },
            { app: { ...app, folders: { config: 'conf' } }, pagesData: samplePages() },
        )
        expect(JSON.parse(home.meta.structuredData)['@graph'][0].name).toBe('Example GmbH')
        expect(warnings()).toEqual([])
    })
})
