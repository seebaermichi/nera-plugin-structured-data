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
import { CONFIG_FILE, appName, loadConfig } from './src/config.js'
import { createGraphBuilder } from './src/graph.js'
import { serialize } from './src/serialize.js'
import { resolveOrigin, siteUrl } from './src/urls.js'
import { warn } from './src/warn.js'

export const NO_ENTITY_HINT =
    `neither config/${CONFIG_FILE} (\`entity.name\`) nor config/app.yaml (\`name\`) names ` +
    'the site, so no structured data was emitted. Set `name` in config/app.yaml, or add ' +
    `config/${CONFIG_FILE} with \`entity.name\` (the package ships an annotated ${CONFIG_FILE}).`

export const NO_ORIGIN_HINT =
    'no site origin, so no structured data was emitted. Set `origin` in ' +
    'config/app.yaml (or `app_origin` in config/canonical-links.yaml).'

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
    const config = loadConfig({ cwd, app })
    // Checked before resolveConfig, so the app.name fallback is checked here too.
    if (!config.entity.name && !appName(app)) {
        warn(NO_ENTITY_HINT)
        return pagesData
    }
    const origin = resolveOrigin({ cwd, app })
    if (!origin) {
        warn(NO_ORIGIN_HINT)
        return pagesData
    }

    const buildGraph = createGraphBuilder({
        config,
        site: siteUrl(origin, app.basePath),
        app,
        pagesData,
        onWarning: warn,
    })
    return pagesData.map((page) => {
        if (!page?.meta?.layout) return page
        const structuredData = serialize(buildGraph(page.meta))
        return structuredData ? { ...page, meta: { ...page.meta, structuredData } } : page
    })
}
