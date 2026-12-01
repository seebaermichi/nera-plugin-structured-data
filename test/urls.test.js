import { describe, expect, it } from 'vitest'
import { joinUrl, resolveOrigin, siteUrl } from '@nera-static/plugin-utils/urls'
import { absoluteUrl, pageUrl } from '../src/urls.js'

describe('pageUrl', () => {
    it('joins siteUrl and the href verbatim for an ASCII href', () => {
        expect(pageUrl('https://example.com', '/index.html')).toBe('https://example.com/index.html')
        expect(pageUrl('https://example.com/sub', '/blog/post.html')).toBe('https://example.com/sub/blog/post.html')
    })

    it('percent-encodes a non-ASCII or spaced href', () => {
        expect(pageUrl('https://example.com', '/über uns.html')).toBe('https://example.com/%C3%BCber%20uns.html')
    })

    it('does not encode an already-encoded href twice', () => {
        expect(pageUrl('https://example.com', '/%C3%BCber%20uns.html')).toBe('https://example.com/%C3%BCber%20uns.html')
    })

    // The chain index.js runs: resolveOrigin → siteUrl → pageUrl.
    const cases = [
        ['no base_path', { origin: 'https://example.com' }],
        ['base_path /sub', { origin: 'https://example.com', basePath: '/sub' }],
        ['an origin with whitespace and a trailing slash', { origin: ' https://example.com/ ', basePath: '/sub' }],
    ]
    const hrefs = ['/index.html', '/blog/post.html', '/de/blog/über uns.html']

    it.each(cases)('equals the sitemap\'s joinUrl: %s', (_, app) => {
        const origin = resolveOrigin({ app })
        const site = siteUrl(origin, app.basePath)
        for (const href of hrefs) {
            expect(pageUrl(site, href)).toBe(joinUrl(origin, app.basePath, href))
        }
    })

    it('builds on a trimmed origin', () => {
        const site = siteUrl(resolveOrigin({ app: { origin: ' https://example.com/ ' } }), '')
        expect(pageUrl(site, '/über uns.html')).toBe('https://example.com/%C3%BCber%20uns.html')
    })
})

describe('absoluteUrl', () => {
    const base = 'https://example.com/sub'

    it('resolves root-relative and bare paths from the site root', () => {
        expect(absoluteUrl('/img/logo.png', base)).toBe('https://example.com/sub/img/logo.png')
        expect(absoluteUrl('img/logo.png', base)).toBe('https://example.com/sub/img/logo.png')
        expect(absoluteUrl('/', base)).toBe('https://example.com/sub/')
    })

    it('percent-encodes a relative path once, like a page URL', () => {
        expect(absoluteUrl('/img/größe 1.png', base)).toBe('https://example.com/sub/img/gr%C3%B6%C3%9Fe%201.png')
        expect(absoluteUrl('img/gr%C3%B6%C3%9Fe%201.png', base)).toBe('https://example.com/sub/img/gr%C3%B6%C3%9Fe%201.png')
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
