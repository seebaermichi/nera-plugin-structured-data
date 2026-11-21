// The opt-in BreadcrumbList (ROADMAP D11): with `breadcrumbs: true`, a page
// gets a node `<pageUrl>#breadcrumbs` whose trail is the index pages of its
// ancestor directories (`/index.html`, `/de/index.html`,
// `/de/blog/index.html`, …), shallowest first, then the page itself. Only an
// ancestor that core renders (it has a `layout`), that has a `title` and that
// is in the page's language joins the trail; every other level is skipped.
// Google (BreadcrumbList docs, checked 2026-11-21) needs at least two
// `ListItem`s, each with `position`, `name` and `item`.

import { pageUrl } from './urls.js'

export const breadcrumbsId = (page) => `${page}#breadcrumbs`

const INDEX = 'index.html'

const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value : undefined)

/**
 * The index-page hrefs of every directory above and including the one
 * `href` sits in, shallowest first: `/de/blog/post.html` →
 * `['/index.html', '/de/index.html', '/de/blog/index.html']`.
 *
 * @param {string} href `meta.href`
 * @returns {string[]}
 */
export function ancestorIndexes(href) {
    const dirs = href.split('/').slice(1, -1)
    return dirs.reduce(
        (hrefs, dir, index) => [...hrefs, `/${dirs.slice(0, index + 1).join('/')}/${INDEX}`],
        [`/${INDEX}`]
    )
}

/**
 * A per-build breadcrumb builder over all pages. The index pages are looked
 * up by `meta.href` once, not per page.
 *
 * @param {{ pagesData?: Array<{ meta?: object }>, site: string, app?: object }} options
 * @returns {(meta: object, lang?: string) => object | undefined} the page's
 *     BreadcrumbList node, or undefined when its trail would have fewer than
 *     two items or the page has no title
 */
export function createBreadcrumbs({ pagesData = [], site, app = {} }) {
    const indexes = new Map()
    for (const page of pagesData) {
        const meta = page?.meta
        if (meta?.layout && typeof meta.href === 'string' && meta.href.endsWith(`/${INDEX}`)) {
            indexes.set(meta.href, meta)
        }
    }
    const langOf = (meta) => text(meta.lang) || text(app.lang)

    return (meta, lang) => {
        const name = text(meta.title)
        if (!name || typeof meta.href !== 'string') return undefined
        const trail = ancestorIndexes(meta.href)
            .filter((href) => href !== meta.href)
            .map((href) => indexes.get(href))
            .filter((ancestor) => ancestor && text(ancestor.title) && langOf(ancestor) === lang)
            .map((ancestor) => ({ name: ancestor.title, href: ancestor.href }))
        trail.push({ name, href: meta.href })
        if (trail.length < 2) return undefined
        const url = pageUrl(site, meta.href)
        return {
            '@id': breadcrumbsId(url),
            '@type': 'BreadcrumbList',
            itemListElement: trail.map((item, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: item.name,
                item: pageUrl(site, item.href),
            })),
        }
    }
}
