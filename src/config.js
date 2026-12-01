// The site's `config/structured-data.yaml`: read inside the hook, merged
// over defaults() block by block and key by key by the shared reader of
// @nera-static/plugin-utils/config, and resolved per page language.
// `loadPluginConfig` returns `{}` for a missing file; whether there is enough
// to emit anything (an entity name) is the caller's check.

import { createConfigReader, loadPluginConfig } from '@nera-static/plugin-utils/config'
import { localize, siteLang } from '@nera-static/plugin-utils/lang'
import { createLogger } from '@nera-static/plugin-utils/log'
import { isPlainObject, isText } from '@nera-static/plugin-utils/values'
import { DEFAULT_EVENT_KEY } from './event.js'

const log = createLogger('plugin-structured-data')

/** The config file's name in the site's config folder, without `.yaml`. */
export const CONFIG_NAME = 'structured-data'

/** The config file as the site owner knows it, the prefix of every config warning. */
export const CONFIG_FILE = `config/${CONFIG_NAME}.yaml`

export const DEFAULT_ENTITY_TYPE = 'Organization'
export const DEFAULT_ARTICLE_KEY = 'is_blog_{lang}'
export const DEFAULT_ARTICLE_TYPE = 'BlogPosting'

/** Printed once, with nothing emitted, when neither the config nor app.yaml names the site. */
export const NO_ENTITY_HINT =
    `neither ${CONFIG_FILE} (\`entity.name\`) nor config/app.yaml (\`name\`) names ` +
    'the site, so no structured data was emitted. Set `name` in config/app.yaml, or add ' +
    `${CONFIG_FILE} with \`entity.name\` (the package ships an annotated ${CONFIG_NAME}.yaml).`

/** Printed once, with nothing emitted, when the site has no origin. */
export const NO_ORIGIN_HINT =
    'no site origin, so no structured data was emitted. Set `origin` in ' +
    'config/app.yaml (or `app_origin` in config/canonical-links.yaml).'

const DEFAULTS = Object.freeze({
    entity: { type: DEFAULT_ENTITY_TYPE },
    website: {},
    articles: { key: DEFAULT_ARTICLE_KEY, type: DEFAULT_ARTICLE_TYPE },
    events: { key: DEFAULT_EVENT_KEY },
    breadcrumbs: false,
})

// Every key reader below takes `(key, value, current, reader)`: `key` is the
// dotted path the warnings name (`entity.type`), `current` the value kept
// when `value` is invalid, `reader` the shared config reader that warns.

// A string, or a map from language code to string.
const isLocalized = (value) =>
    isText(value) || (isPlainObject(value) && Object.values(value).every(isText))

const readLocalized = (key, value, current, reader) =>
    isLocalized(value) ? value : reader.bad(key, value, current)

const readText = (key, value, current, reader) =>
    isText(value) ? value : reader.bad(key, value, current)

// A string or a list of strings (or of `isItem`), normalised to a list.
const readList = (isItem = isText) => (key, value, current, reader) => {
    const list = Array.isArray(value) ? value : [value]
    return list.length && list.every(isItem) ? list : reader.bad(key, value, current)
}

const readTextList = readList()

// A one-line text address, or a PostalAddress mapping whose keys are
// schema.org property names (`streetAddress`, `postalCode`, …) and whose
// values may be per-language maps. A mapping is therefore always an
// address, never a language map of a text address.
function readAddress(key, value, current, reader) {
    if (isText(value)) return value
    if (isPlainObject(value) && Object.keys(value).length && Object.values(value).every(isLocalized)) {
        return value
    }
    return reader.bad(key, value, current)
}

const readProperties = (key, value, current, reader) =>
    isPlainObject(value) ? value : reader.bad(key, value, current)

const ENTITY_READERS = {
    type: (key, value, current, reader) =>
        (Array.isArray(value) ? readTextList : readText)(key, value, current, reader),
    name: readLocalized,
    url: readLocalized,
    logo: readLocalized,
    image: readLocalized,
    description: readLocalized,
    email: readLocalized,
    telephone: readLocalized,
    address: readAddress,
    same_as: readTextList,
    area_served: readList(isLocalized),
    opening_hours: readTextList,
    properties: readProperties,
}

const WEBSITE_READERS = {
    name: readLocalized,
}

const ARTICLE_READERS = {
    key: readText,
    type: readText,
}

const EVENT_READERS = {
    key: readText,
}

// A block (`entity:`, …) over its defaults, key by key. Only the block's
// own keys count (`Object.hasOwn`), so `constructor:` or `toString:` warns
// as unknown like any typo. A key present but empty reads as null in YAML
// and keeps its default, like an absent key; a block that is not a mapping
// keeps all of them.
const readBlock = (name, readers) => (value, current, reader) => {
    if (!isPlainObject(value)) return reader.ignore(name, 'a mapping')
    const block = { ...current }
    for (const [key, item] of Object.entries(value)) {
        if (!Object.hasOwn(readers, key)) {
            reader.unknown(`${name}.`, key)
            continue
        }
        if (item === null) continue
        const result = readers[key](`${name}.${key}`, item, block[key], reader)
        if (result !== undefined) block[key] = result
    }
    return block
}

const READERS = {
    entity: readBlock('entity', ENTITY_READERS),
    website: readBlock('website', WEBSITE_READERS),
    articles: readBlock('articles', ARTICLE_READERS),
    events: readBlock('events', EVENT_READERS),
    breadcrumbs: (value, current, reader) =>
        typeof value === 'boolean' ? value : reader.bad('breadcrumbs', value, current),
}

/** The full default config, a fresh copy on every call: what a site without the file gets. */
export function defaults() {
    return structuredClone(DEFAULTS)
}

/**
 * Merges a raw config object over the defaults, block by block and key by
 * key. An invalid value or an unknown key warns and is dropped, so a typo
 * never fails the build. Pure apart from warnings.
 *
 * @param {unknown} raw parsed `config/structured-data.yaml`
 * @param {{ warn?: (message: string) => void }} [options] where warnings go
 *     (default: the plugin's logger, `⚠️ plugin-structured-data: …`)
 * @returns {{
 *     entity: object,
 *     website: object,
 *     articles: { key: string, type: string },
 *     events: { key: string },
 *     breadcrumbs: boolean,
 * }}
 */
export function normalizeConfig(raw, { warn = log.warn } = {}) {
    return createConfigReader({ file: CONFIG_FILE, defaults: DEFAULTS, readers: READERS, warn }).normalize(raw)
}

/**
 * Reads and normalises the site's `config/structured-data.yaml`. Called
 * inside the hook, never at module scope, so each build (and each test)
 * sees the current file. `app.folders.config` is honoured when set.
 *
 * @param {{ cwd?: string, app?: object, warn?: (message: string) => void }} [options]
 * @returns {ReturnType<typeof normalizeConfig>}
 */
export function loadConfig({ cwd = process.cwd(), app, warn } = {}) {
    return normalizeConfig(loadPluginConfig(CONFIG_NAME, { cwd, app }), { warn })
}

// One value in the page's language, else the site's (`app.lang`); undefined
// when neither resolves, which leaves the field out. A site without `lang`
// has no fallback: no language is invented.
const inLanguage = (value, lang, app) =>
    localize(value, lang, { fallbacks: [siteLang(app, null)] }) ?? undefined

const localizeEach = (list, lang, app) => list?.map((item) => inLanguage(item, lang, app))

function localizeAddress(address, lang, app) {
    if (!isPlainObject(address)) return address
    return Object.fromEntries(
        Object.entries(address).map(([key, value]) => [key, inLanguage(value, lang, app)]),
    )
}

/**
 * The site's `name` from `config/app.yaml`, the fallback for both
 * `entity.name` and `website.name`; undefined when it is not a non-empty
 * string.
 *
 * @param {object} [app]
 * @returns {string | undefined}
 */
export const appName = (app) => (isText(app?.name) ? app.name : undefined)

/**
 * The article selector key for a language: `{lang}` replaced by it. Without
 * a language, `{lang}` goes together with the `_` or `-` before it, so the
 * default reads `is_blog` rather than `is_blog_undefined`.
 */
export function articleKey(key, lang) {
    return lang ? key.replaceAll('{lang}', lang) : key.replace(/[_-]?\{lang\}/g, '')
}

/**
 * The normalised config resolved for one page: every per-language value
 * picked for `lang`, else for `app.lang`, `entity.name` and `website.name`
 * falling back to `app.name`, and the article key filled in. `lang` is the
 * page language as `pageLang(meta, app, null)` gives it: `meta.lang`, else
 * `app.lang`, trimmed, a blank value counting as absent, and `null` when
 * neither is set. The event key is used as written, with no `{lang}`.
 * Values that do not resolve are undefined; serialisation drops them.
 *
 * @param {ReturnType<typeof normalizeConfig>} config
 * @param {{ lang?: string | null, app?: object }} options
 */
export function resolveConfig(config, { lang, app } = {}) {
    const text = (value) => inLanguage(value, lang, app)
    const { entity, website, articles, events } = config
    return {
        entity: {
            type: entity.type,
            name: text(entity.name) || appName(app),
            url: text(entity.url),
            logo: text(entity.logo),
            image: text(entity.image),
            description: text(entity.description),
            email: text(entity.email),
            telephone: text(entity.telephone),
            address: localizeAddress(entity.address, lang, app),
            same_as: entity.same_as,
            area_served: localizeEach(entity.area_served, lang, app),
            opening_hours: entity.opening_hours,
            properties: entity.properties,
        },
        website: {
            name: text(website.name) || appName(app),
        },
        articles: {
            key: articleKey(articles.key, lang),
            type: articles.type,
        },
        events: {
            key: events.key,
        },
    }
}
