// The JSON-LD graph of one page: the site entity
// and the WebSite node on every page, plus an article node on the pages the
// `articles.key` frontmatter key marks, after the page's `structured_data`
// escape hatch, and an Event node on the pages with an `events.key`
// mapping, and with `breadcrumbs: true` a BreadcrumbList.
// Nodes reference each other by `@id`
// within the one `@graph`. Empty fields may be left undefined here;
// `serialize` drops them and sorts the keys.

import { formatW3C, pageDate } from '@nera-static/plugin-utils/dates'
import { pageLang } from '@nera-static/plugin-utils/lang'
import { isPlainObject, isText } from '@nera-static/plugin-utils/values'

import { createBreadcrumbs } from './breadcrumbs.js'
import { resolveConfig } from './config.js'
import { eventNode } from './event.js'
import { OVERRIDE_KEY, applyOverride } from './override.js'
import { absoluteUrl, pageUrl } from './urls.js'

export const CONTEXT = 'https://schema.org'

const SCHEMA_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

// The entity keys the typed config owns. `entity.properties` may not set
// them: a passthrough `@id` would break every reference to the entity.
export const ENTITY_KEYS = [
    '@id',
    '@type',
    'name',
    'url',
    'logo',
    'image',
    'description',
    'email',
    'telephone',
    'address',
    'sameAs',
    'areaServed',
    'openingHoursSpecification',
]

/**
 * The `@id`s, independent of the node's type, so a changed `@type` never
 * changes an id. `site` is `siteUrl`, `page` is `pageUrl`.
 */
export const entityId = (site) => `${site}/#entity`
export const websiteId = (site) => `${site}/#website`
export const pageNodeId = (page) => `${page}#page`

const ref = (id) => ({ '@id': id })

// `HH:MM` → `HH:MM:SS`, the format Google documents for `opens`/`closes`.
// `24:00` is accepted as a closing time and written as `23:59:00`, Google's
// spelling of "open until midnight".
function readTime(value, { closing = false } = {}) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value)
    if (!match) return undefined
    const hours = Number(match[1])
    const minutes = Number(match[2])
    if (closing && hours === 24 && minutes === 0) return '23:59:00'
    if (hours > 23 || minutes > 59) return undefined
    return `${String(hours).padStart(2, '0')}:${match[2]}:00`
}

// `Mo-Fr`, `Mo,We,Fr`, `Fr-Mo` (wraps over the week end) → schema.org day
// URLs in the order written. Undefined for an unknown day code.
function readDays(value) {
    const days = []
    for (const part of value.split(',')) {
        const [from, to, ...rest] = part.split('-')
        const start = DAY_CODES.indexOf(from)
        const end = to === undefined ? start : DAY_CODES.indexOf(to)
        if (rest.length || start < 0 || end < 0) return undefined
        for (let index = start; ; index = (index + 1) % 7) {
            days.push(`${CONTEXT}/${SCHEMA_DAYS[index]}`)
            if (index === end) break
        }
    }
    return days
}

/**
 * One `opening_hours` entry in schema.org's `openingHours` syntax
 * (`Mo-Fr 09:00-17:00`, `Sa 10:00-14:00`, `Mo-Fr 09:00-12:00,13:00-17:00`)
 * as `OpeningHoursSpecification` nodes, one per time range. Undefined when
 * the entry does not parse.
 *
 * @param {string} entry
 * @returns {object[] | undefined}
 */
export function parseOpeningHours(entry) {
    const parts = entry.trim().split(/\s+/)
    if (parts.length !== 2) return undefined
    const dayOfWeek = readDays(parts[0])
    if (!dayOfWeek) return undefined
    const specs = []
    for (const range of parts[1].split(',')) {
        const [from, to, ...rest] = range.split('-')
        const opens = from && readTime(from)
        const closes = to && readTime(to, { closing: true })
        if (rest.length || !opens || !closes) return undefined
        specs.push({ '@type': 'OpeningHoursSpecification', dayOfWeek, opens, closes })
    }
    return specs
}

function openingHoursSpecification(entries, onWarning) {
    if (!entries) return undefined
    return entries.flatMap((entry) => {
        const specs = parseOpeningHours(entry)
        if (specs) return specs
        onWarning(
            `config/structured-data.yaml: ignoring entity.opening_hours ${JSON.stringify(entry)}, ` +
                'expected e.g. "Mo-Fr 09:00-17:00"',
        )
        return []
    })
}

// The passthrough without the keys the typed config owns, each collision
// warned about once.
function passthrough(properties, onWarning) {
    if (!properties) return {}
    const kept = {}
    for (const [key, value] of Object.entries(properties)) {
        if (ENTITY_KEYS.includes(key)) {
            onWarning(
                `config/structured-data.yaml: ignoring entity.properties.${key}, ` +
                    'set it with the matching entity key instead',
            )
            continue
        }
        kept[key] = value
    }
    return kept
}

// A mapping whose every value failed to resolve for the page's language is
// left out, rather than emitted as a bare `{ "@type": "PostalAddress" }`.
function postalAddress(address) {
    if (!isPlainObject(address)) return address
    if (Object.values(address).every((value) => value === undefined)) return undefined
    return { '@type': 'PostalAddress', ...address }
}

function entityNode(entity, { site, openingHours, properties }) {
    return {
        ...properties,
        '@id': entityId(site),
        '@type': entity.type,
        name: entity.name,
        url: absoluteUrl(entity.url, site) || `${site}/`,
        logo: absoluteUrl(entity.logo, site),
        image: absoluteUrl(entity.image, site),
        description: entity.description,
        email: entity.email,
        telephone: entity.telephone,
        address: postalAddress(entity.address),
        sameAs: entity.same_as,
        areaServed: entity.area_served,
        openingHoursSpecification: openingHours,
    }
}

function websiteNode(website, { site, lang }) {
    return {
        '@id': websiteId(site),
        '@type': 'WebSite',
        name: website.name,
        url: `${site}/`,
        inLanguage: lang,
        publisher: ref(entityId(site)),
    }
}

// The node a non-article page starts from when its frontmatter brings its
// own; the override supplies `@type` and everything else.
function scaffoldNode(meta, { site, app, lang }) {
    const url = pageUrl(site, meta.href, app)
    return { '@id': pageNodeId(url), url, inLanguage: lang }
}

// The article image: plugin-images' 1200×630 crop over the frontmatter image.
const articleImage = (meta, site) =>
    absoluteUrl(meta.images?.image?.og?.src, site) || absoluteUrl(meta.image, site)

// An article date in UTC with a time and a time zone, which Google's Article
// docs ask for ("Invalid date/time value", "Missing time zone" otherwise):
// `formatW3C` writes UTC midnight as a plain day, which gets `T00:00:00Z`.
function articleDate(date) {
    const text = formatW3C(date)
    if (text === null) return undefined
    return text.includes('T') ? text : `${text}T00:00:00Z`
}

function articleNode(meta, { type, site, app, lang, onWarning }) {
    const url = pageUrl(site, meta.href, app)
    // Authored keys only, never `createdAt` (core's file birth time, the
    // same for every file in CI); an unusable value warns and the next key
    // is tried. An unedited post's honest dateModified is its datePublished.
    const published = pageDate(meta, 'published', { warn: onWarning })
    const updated = pageDate(meta, 'updated', { warn: onWarning }) ?? published
    return {
        '@id': pageNodeId(url),
        '@type': type,
        headline: isText(meta.title) ? meta.title : undefined,
        description: [meta.description, meta.sub_title].find(isText),
        datePublished: articleDate(published),
        dateModified: articleDate(updated),
        image: articleImage(meta, site),
        author: ref(entityId(site)),
        publisher: ref(entityId(site)),
        inLanguage: lang,
        mainEntityOfPage: url,
        url,
    }
}

/**
 * A per-build graph builder. What does not depend on the page is checked
 * once here, so a config warning appears once per build, not once per page.
 *
 * @param {{
 *     config: ReturnType<import('./config.js').normalizeConfig>,
 *     site: string,
 *     app?: object,
 *     pagesData?: Array<{ meta?: object }>,
 *     onWarning?: (message: string) => void,
 * }} options `site` is `siteUrl(origin, app.basePath)`; `pagesData` (every
 *     page of the build) is where breadcrumbs find the ancestor index pages
 * @returns {(meta: object) => object | undefined} the page's
 *     `{ '@context', '@graph' }`, or undefined when its frontmatter sets
 *     `structured_data: false`
 */
export function createGraphBuilder({ config, site, app = {}, pagesData = [], onWarning = () => {} }) {
    const openingHours = openingHoursSpecification(config.entity.opening_hours, onWarning)
    const properties = passthrough(config.entity.properties, onWarning)
    const breadcrumbs = config.breadcrumbs ? createBreadcrumbs({ pagesData, site, app }) : undefined

    return (meta) => {
        // `structured_data: false`: no block at all, and no date warnings for a page that emits none.
        if (meta[OVERRIDE_KEY] === false) return undefined
        // The page's own language, else the site's, trimmed; core infers
        // none, so neither does the plugin (null: no `inLanguage`).
        const lang = pageLang(meta, app, null)
        const { entity, website, articles, events } = resolveConfig(config, { lang, app })
        const page = applyOverride({
            override: meta[OVERRIDE_KEY],
            generated: meta[articles.key]
                ? articleNode(meta, { type: articles.type, site, app, lang, onWarning })
                : undefined,
            scaffold: scaffoldNode(meta, { site, app, lang }),
            href: meta.href,
            onWarning,
        })
        const graph = [
            entityNode(entity, { site, openingHours, properties }),
            websiteNode(website, { site, lang }),
        ]
        if (page) graph.push(page)
        if (meta[events.key] !== undefined) {
            const event = eventNode(meta, {
                key: events.key,
                site,
                app,
                lang,
                organizer: ref(entityId(site)),
                image: articleImage(meta, site),
                onWarning,
            })
            if (event) graph.push(event)
        }
        const trail = breadcrumbs?.(meta, lang)
        if (trail) graph.push(trail)
        return { '@context': CONTEXT, '@graph': graph }
    }
}
