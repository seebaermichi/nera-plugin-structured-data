/**
 * @nera-static/plugin-structured-data — schema.org JSON-LD for every page.
 *
 * `getMetaData` builds one `@graph` per rendered page (site entity, WebSite,
 * and an article node on article pages) and stores it, serialised and
 * escaped, as the string `meta.structuredData`, which the
 * published view prints into the head. Nothing is written into `public/`.
 *
 * The hook stays synchronous and returns an array in every branch, because
 * core drops any other return shape with only a warning.
 */
import { createLogger } from '@nera-static/plugin-utils/log'
import { resolveOrigin, siteUrl } from '@nera-static/plugin-utils/urls'
import { NO_ENTITY_HINT, NO_ORIGIN_HINT, appName, loadConfig } from './src/config.js'
import { createGraphBuilder } from './src/graph.js'
import { serialize } from './src/serialize.js'

const log = createLogger('plugin-structured-data')

/**
 * Sets `meta.structuredData` on every page with a `layout` (core renders no
 * other). Without an entity name (`entity.name`, else `app.name`) or an
 * origin there is nothing valid to emit, so it warns once and returns the
 * pages unchanged.
 *
 * @param {{ app: object, pagesData: Array<{ content: string, meta: object }> }} data
 * @returns {Array<{ content: string, meta: object }>}
 */
export function getMetaData({ app = {}, pagesData = [] } = {}) {
    const cwd = process.cwd()
    const config = loadConfig({ cwd, app, warn: log.warn })
    // Checked before resolveConfig, so the app.name fallback is checked here too.
    if (!config.entity.name && !appName(app)) {
        log.warn(NO_ENTITY_HINT)
        return pagesData
    }
    const origin = resolveOrigin({ cwd, app })
    if (!origin) {
        log.warn(NO_ORIGIN_HINT)
        return pagesData
    }

    const buildGraph = createGraphBuilder({
        config,
        site: siteUrl(origin, app.basePath),
        app,
        pagesData,
        onWarning: log.warn,
    })
    return pagesData.map((page) => {
        if (!page?.meta?.layout) return page
        const structuredData = serialize(buildGraph(page.meta))
        return structuredData ? { ...page, meta: { ...page.meta, structuredData } } : page
    })
}
