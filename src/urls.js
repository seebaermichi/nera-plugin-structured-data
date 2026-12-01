// The URLs of the graph: `pageUrl` for a page's `url`, `mainEntityOfPage`
// and `@id`s, `absoluteUrl` for URL values from the config and frontmatter.
// Origin, `siteUrl`, `joinUrl` and encoding come from
// `@nera-static/plugin-utils/urls`, so a page URL is the sitemap's `<loc>`
// for the same page, percent-encoded.

import { encodePath, hasScheme, joinUrl } from '@nera-static/plugin-utils/urls'

/**
 * The absolute URL of a page: `siteUrl` + the logical `meta.href`,
 * percent-encoded but otherwise verbatim (`/index.html` stays), exactly as
 * `joinUrl` builds it for the sitemap.
 *
 * @param {string} site from `siteUrl`
 * @param {string} href `meta.href`
 * @returns {string} e.g. `'https://ex.com/sub/%C3%BCber%20uns.html'`
 */
export function pageUrl(site, href) {
    return joinUrl(site, '', href)
}

/**
 * Makes a config or frontmatter URL absolute against `siteUrl`. A value with
 * a scheme (`https://…`, `mailto:…`) is returned untouched; a
 * protocol-relative `//host/…` gets the site's scheme; a root-relative
 * `/img/a.png` or a bare `img/a.png` is resolved from the site root, under
 * `base_path` like every other site link, its path percent-encoded like a
 * page URL. Anything but a non-empty string gives undefined, so the caller's
 * field is omitted.
 *
 * @param {unknown} value
 * @param {string} site from `siteUrl`
 * @returns {string | undefined}
 */
export function absoluteUrl(value, site) {
    if (typeof value !== 'string') return undefined
    const url = value.trim()
    if (url === '') return undefined
    if (url.startsWith('//')) {
        const scheme = hasScheme(site) ? site.slice(0, site.indexOf(':') + 1) : 'https:'
        return `${scheme}${url}`
    }
    if (hasScheme(url)) return url
    return `${site}${encodePath(url.startsWith('/') ? url : `/${url}`)}`
}
