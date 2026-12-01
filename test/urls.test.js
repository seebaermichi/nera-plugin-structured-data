import { describe, expect, it } from 'vitest'
import { tempDir, writeFiles } from '@nera-static/test-utils'
import { absoluteUrl, pageUrl, resolveOrigin, siteUrl, trimOrigin } from '../src/urls.js'

// plugin-canonical-links 2.2.x, verbatim: getOrigin + getBaseUrl + getCanonical.
function canonicalHref(app, canonicalConfig, href) {
    const raw = app?.origin || canonicalConfig.app_origin
    const origin = typeof raw === 'string' ? raw.replace(/\/+$/, '') : raw
    const basePath = app?.basePath
    const baseUrl = typeof basePath === 'string' ? `${origin}${basePath.replace(/\/+$/, '')}` : origin
    return `${baseUrl}${href}`
}

describe('trimOrigin', () => {
    it('strips trailing slashes', () => {
        expect(trimOrigin('https://example.com/')).toBe('https://example.com')
        expect(trimOrigin('https://example.com///')).toBe('https://example.com')
        expect(trimOrigin('https://example.com')).toBe('https://example.com')
    })

    it('gives an empty string for anything but a string', () => {
        expect(trimOrigin(undefined)).toBe('')
        expect(trimOrigin(42)).toBe('')
    })
})

describe('resolveOrigin', () => {
    it('prefers app.origin', () => {
        const cwd = writeFiles(tempDir(), { 'config/canonical-links.yaml': 'app_origin: https://other.example\n' })
        expect(resolveOrigin({ cwd, app: { origin: 'https://example.com/' } })).toBe('https://example.com')
    })

    it('falls back to app_origin in config/canonical-links.yaml', () => {
        const cwd = writeFiles(tempDir(), { 'config/canonical-links.yaml': 'app_origin: https://canonical.example/\n' })
        expect(resolveOrigin({ cwd, app: {} })).toBe('https://canonical.example')
    })

    it('honours app.folders.config', () => {
        const cwd = writeFiles(tempDir(), { 'conf/canonical-links.yaml': 'app_origin: https://conf.example\n' })
        expect(resolveOrigin({ cwd, app: { folders: { config: 'conf' } } })).toBe('https://conf.example')
    })

    it('gives an empty string without any origin', () => {
        expect(resolveOrigin({ cwd: tempDir(), app: {} })).toBe('')
        expect(resolveOrigin({ cwd: writeFiles(tempDir(), { 'config/canonical-links.yaml': '- a list\n' }), app: {} })).toBe('')
    })
})

describe('siteUrl and pageUrl', () => {
    it('joins origin, basePath and href', () => {
        expect(siteUrl('https://example.com', '')).toBe('https://example.com')
        expect(siteUrl('https://example.com', '/sub')).toBe('https://example.com/sub')
        expect(siteUrl('https://example.com', '/sub/')).toBe('https://example.com/sub')
        expect(siteUrl('https://example.com', undefined)).toBe('https://example.com')
        expect(pageUrl('https://example.com/sub', '/blog/post.html')).toBe('https://example.com/sub/blog/post.html')
    })

    const cases = [
        ['origin with a trailing slash', { origin: 'https://example.com/' }, {}],
        ['no basePath key', { origin: 'https://example.com' }, {}],
        ['basePath empty', { origin: 'https://example.com', basePath: '' }, {}],
        ['basePath /sub', { origin: 'https://example.com/', basePath: '/sub' }, {}],
        ['app_origin from canonical-links', { basePath: '' }, { app_origin: 'https://canonical.example/' }],
        ['app_origin with basePath', { basePath: '/sub' }, { app_origin: 'https://canonical.example' }],
    ]
    const hrefs = ['/index.html', '/blog/post.html', '/de/blog/beitrag.html']

    it.each(cases)('matches canonical-links exactly: %s', (_, app, canonicalConfig) => {
        const files = canonicalConfig.app_origin
            ? { 'config/canonical-links.yaml': `app_origin: ${canonicalConfig.app_origin}\n` }
            : {}
        const cwd = writeFiles(tempDir(), files)
        const site_ = siteUrl(resolveOrigin({ cwd, app }), app.basePath)
        for (const href of hrefs) {
            expect(pageUrl(site_, href)).toBe(canonicalHref(app, canonicalConfig, href))
        }
    })
})

describe('absoluteUrl', () => {
    const base = 'https://example.com/sub'

    it('resolves root-relative and bare paths from the site root', () => {
        expect(absoluteUrl('/img/logo.png', base)).toBe('https://example.com/sub/img/logo.png')
        expect(absoluteUrl('img/logo.png', base)).toBe('https://example.com/sub/img/logo.png')
        expect(absoluteUrl('/', base)).toBe('https://example.com/sub/')
    })

    it('passes an already absolute URL through untouched', () => {
        expect(absoluteUrl('https://cdn.example.org/a.png', base)).toBe('https://cdn.example.org/a.png')
        expect(absoluteUrl('mailto:hello@example.com', base)).toBe('mailto:hello@example.com')
        expect(absoluteUrl('HTTP://Example.org/A', base)).toBe('HTTP://Example.org/A')
    })

    it('gives a protocol-relative URL the site scheme', () => {
        expect(absoluteUrl('//cdn.example.org/a.png', base)).toBe('https://cdn.example.org/a.png')
        expect(absoluteUrl('//cdn.example.org/a.png', 'http://localhost')).toBe('http://cdn.example.org/a.png')
    })

    it('gives undefined for empty or non-string values', () => {
        expect(absoluteUrl('', base)).toBeUndefined()
        expect(absoluteUrl('  ', base)).toBeUndefined()
        expect(absoluteUrl(undefined, base)).toBeUndefined()
        expect(absoluteUrl({ en: '/a' }, base)).toBeUndefined()
    })
})
