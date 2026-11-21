// URL helpers (ROADMAP D3): the site origin, `siteUrl`, `pageUrl` and
// absolute URLs for config and frontmatter values. `pageUrl` must be the
// exact string @nera-static/plugin-canonical-links emits for the same page,
// so `url`/`mainEntityOfPage` and `<link rel="canonical">` never disagree;
// the joins below mirror its `getOrigin`/`getBaseUrl`/`getCanonical`.

import path from 'path'
import { getConfig } from '@nera-static/plugin-utils'

// A URL scheme (`https:`, `mailto:`, `tel:`, …), per RFC 3986.
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * The origin without trailing slashes, or '' when it is not a non-empty
 * string. Whitespace is kept, like canonical-links does, so both plugins
 * build the same string from the same value.
 */
export function trimOrigin(origin) {
    return typeof origin === 'string' ? origin.replace(/\/+$/, '') : ''
}

/**
 * The site origin: `app.origin`, else `app_origin` from
 * `config/canonical-links.yaml` — the order canonical-links, sitemap and
 * validate use. '' when neither is set. The canonical-links file is only
 * read when `app.origin` is missing; a missing file reads as `{}`.
 *
 * @param {{ cwd?: string, app?: object }} [options]
 * @returns {string}
 */
export function resolveOrigin({ cwd = process.cwd(), app } = {}) {
    const own = trimOrigin(app?.origin)
    if (own) return own
    const file = path.resolve(cwd, app?.folders?.config || 'config', 'canonical-links.yaml')
    const canonical = getConfig(file)
    return trimOrigin(isPlainObject(canonical) ? canonical.app_origin : undefined)
}

/**
 * The origin plus core's normalised `app.basePath` ('' or '/sub'), trailing
 * slashes trimmed. Ids (`<siteUrl>/#entity`) and absolute URLs hang off it.
 *
 * @param {string} origin from `resolveOrigin`
 * @param {string} [basePath] `app.basePath`
 * @returns {string}
 */
export function siteUrl(origin, basePath) {
    return typeof basePath === 'string'
        ? `${origin}${basePath.replace(/\/+$/, '')}`
        : origin
}

/**
 * The absolute URL of a page: `siteUrl` + the logical `meta.href`, verbatim
 * (`/index.html` stays as is), exactly as canonical-links joins it.
 *
 * @param {string} site from `siteUrl`
 * @param {string} href `meta.href`
 * @returns {string}
 */
export function pageUrl(site, href) {
    return `${site}${href}`
}

/**
 * Makes a config or frontmatter URL absolute against `siteUrl`. A value with
 * a scheme (`https://…`, `mailto:…`) is returned untouched; a
 * protocol-relative `//host/…` gets the site's scheme; a root-relative
 * `/img/a.png` or a bare `img/a.png` is resolved from the site root, under
 * `base_path` like every other site link. Anything but a non-empty string
 * gives undefined, so the caller's field is omitted.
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
        const scheme = SCHEME.exec(site)
        return scheme ? `${scheme[0]}${url}` : `https:${url}`
    }
    if (SCHEME.test(url)) return url
    return url.startsWith('/') ? `${site}${url}` : `${site}/${url}`
}
