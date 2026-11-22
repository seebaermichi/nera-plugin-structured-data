// The site's `config/structured-data.yaml` (ROADMAP D4): read inside the
// hook, normalised key by key with a JS fallback for each, and resolved per
// page language. `getConfig` returns `{}` for a missing file; whether there
// is enough to emit anything (an entity name, D5) is the caller's check.

import path from 'path'
import { getConfig } from '@nera-static/plugin-utils'
import { DEFAULT_EVENT_KEY } from './event.js'
import { warn } from './warn.js'

export const CONFIG_FILE = 'structured-data.yaml'

export const DEFAULT_ENTITY_TYPE = 'Organization'
export const DEFAULT_ARTICLE_KEY = 'is_blog_{lang}'
export const DEFAULT_ARTICLE_TYPE = 'BlogPosting'

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)

const isText = (value) => typeof value === 'string' && value.trim() !== ''

const show = (value) => JSON.stringify(value)

function invalid(key, value) {
    warn(`config/${CONFIG_FILE}: ignoring invalid ${key} ${show(value)}`)
    return undefined
}

// A string, or a map from language code to string (D4).
const isLocalized = (value) =>
    isText(value) || (isPlainObject(value) && Object.values(value).every(isText))

const readLocalized = (key, value) => (isLocalized(value) ? value : invalid(key, value))

const readText = (key, value) => (isText(value) ? value : invalid(key, value))

// A string or a list of strings, normalised to a list.
function readList(key, value, isItem = isText) {
    const list = Array.isArray(value) ? value : [value]
    return list.length && list.every(isItem) ? list : invalid(key, value)
}

// A one-line text address, or a PostalAddress mapping whose keys are
// schema.org property names (`streetAddress`, `postalCode`, …) and whose
// values may be per-language maps. A mapping is therefore always an
// address, never a language map of a text address.
function readAddress(key, value) {
    if (isText(value)) return value
    if (isPlainObject(value) && Object.keys(value).length && Object.values(value).every(isLocalized)) {
        return value
    }
    return invalid(key, value)
}

const readProperties = (key, value) => (isPlainObject(value) ? value : invalid(key, value))

const ENTITY_READERS = {
    type: (key, value) => (Array.isArray(value) ? readList(key, value) : readText(key, value)),
    name: readLocalized,
    url: readLocalized,
    logo: readLocalized,
    image: readLocalized,
    description: readLocalized,
    email: readLocalized,
    telephone: readLocalized,
    address: readAddress,
    same_as: (key, value) => readList(key, value),
    area_served: (key, value) => readList(key, value, isLocalized),
    opening_hours: (key, value) => readList(key, value),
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

// The top-level keys that are a single value rather than a block.
const SETTING_READERS = {
    breadcrumbs: (key, value) => (typeof value === 'boolean' ? value : invalid(key, value)),
}

/** The full default config: what a site without the file gets. */
export function defaults() {
    return {
        entity: { type: DEFAULT_ENTITY_TYPE },
        website: {},
        articles: { key: DEFAULT_ARTICLE_KEY, type: DEFAULT_ARTICLE_TYPE },
        events: { key: DEFAULT_EVENT_KEY },
        breadcrumbs: false,
    }
}

// Reads one block (`entity:`, …) over its defaults. A key present but empty
// reads as null in YAML and keeps its default, like an absent key.
function readBlock(name, raw, readers, base) {
    if (raw === undefined || raw === null) return base
    if (!isPlainObject(raw)) {
        warn(`config/${CONFIG_FILE}: expected a mapping for ${name}, using defaults`)
        return base
    }
    const block = { ...base }
    for (const [key, value] of Object.entries(raw)) {
        const read = readers[key]
        if (!read) {
            warn(`config/${CONFIG_FILE}: ignoring unknown key ${show(`${name}.${key}`)}`)
            continue
        }
        if (value === null) continue
        const result = read(`${name}.${key}`, value)
        if (result !== undefined) block[key] = result
    }
    return block
}

const BLOCKS = {
    entity: ENTITY_READERS,
    website: WEBSITE_READERS,
    articles: ARTICLE_READERS,
    events: EVENT_READERS,
}

/**
 * Merges a raw config object over the defaults, block by block and key by
 * key. An invalid value or an unknown key warns and is dropped, so a typo
 * never fails the build. Pure apart from warnings.
 *
 * @param {unknown} raw parsed `config/structured-data.yaml`
 * @returns {{
 *     entity: object,
 *     website: object,
 *     articles: { key: string, type: string },
 *     events: { key: string },
 *     breadcrumbs: boolean,
 * }}
 */
export function normalizeConfig(raw) {
    const config = defaults()
    if (raw === undefined || raw === null) return config
    if (!isPlainObject(raw)) {
        warn(`config/${CONFIG_FILE}: expected a mapping at the top level, using defaults`)
        return config
    }
    for (const [name, value] of Object.entries(raw)) {
        const readSetting = SETTING_READERS[name]
        if (readSetting) {
            // Empty in YAML reads as null and keeps the default.
            const result = value === null ? undefined : readSetting(name, value)
            if (result !== undefined) config[name] = result
            continue
        }
        const readers = BLOCKS[name]
        if (!readers) {
            warn(`config/${CONFIG_FILE}: ignoring unknown key ${show(name)}`)
            continue
        }
        config[name] = readBlock(name, value, readers, config[name])
    }
    return config
}

/**
 * Reads and normalises the site's `config/structured-data.yaml`. Called
 * inside the hook, never at module scope, so each build (and each test)
 * sees the current file. `app.folders.config` is honoured when set.
 *
 * @param {{ cwd?: string, app?: object }} [options]
 */
export function loadConfig({ cwd = process.cwd(), app } = {}) {
    const file = path.resolve(cwd, app?.folders?.config || 'config', CONFIG_FILE)
    return normalizeConfig(getConfig(file))
}

/**
 * One value in the page's language: a string as is, a language map's entry
 * for `lang`, else its entry for `fallbackLang` (the site's `app.lang`),
 * else undefined, which leaves the field out.
 *
 * @param {unknown} value
 * @param {string} [lang]
 * @param {string} [fallbackLang]
 * @returns {string | undefined}
 */
export function localize(value, lang, fallbackLang) {
    if (typeof value === 'string') return value
    if (!isPlainObject(value)) return undefined
    for (const code of [lang, fallbackLang]) {
        if (code && isText(value[code])) return value[code]
    }
    return undefined
}

const localizeEach = (list, lang, fallbackLang) =>
    list?.map((item) => localize(item, lang, fallbackLang))

function localizeAddress(address, lang, fallbackLang) {
    if (!isPlainObject(address)) return address
    return Object.fromEntries(
        Object.entries(address).map(([key, value]) => [key, localize(value, lang, fallbackLang)])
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
 * picked for `lang` (`meta.lang || app.lang`), `entity.name` and
 * `website.name` falling back to `app.name`, and the article key filled
 * in. The event key is used as written, with no `{lang}`. Values that do
 * not resolve are undefined; serialisation drops them.
 *
 * @param {ReturnType<typeof normalizeConfig>} config
 * @param {{ lang?: string, app?: object }} options
 */
export function resolveConfig(config, { lang, app } = {}) {
    const fallbackLang = app?.lang
    const text = (value) => localize(value, lang, fallbackLang)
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
            address: localizeAddress(entity.address, lang, fallbackLang),
            same_as: entity.same_as,
            area_served: localizeEach(entity.area_served, lang, fallbackLang),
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
