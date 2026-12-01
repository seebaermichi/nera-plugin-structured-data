// The opt-in Event node: a page whose frontmatter carries an
// `events.key` mapping (default `event`) gets a separate node
// `<pageUrl>#event` next to its page node. Google requires `name`,
// `startDate` and `location` (a `Place` with an `address`); `startDate` is
// the one the plugin cannot invent, so without a valid one there is no node.
// Everything is built into new objects, so the node shares nothing with the
// frontmatter or the entity.

import { formatDate } from './dates.js'
import { normalizeDates } from './override.js'
import { absoluteUrl, pageUrl } from './urls.js'

/** The default frontmatter key of the event mapping, `events.key`. */
export const DEFAULT_EVENT_KEY = 'event'

export const eventNodeId = (page) => `${page}#event`

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)

const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value : undefined)

const show = (value) => (value instanceof Date ? 'a date' : JSON.stringify(value))

// A text address as it is, a mapping as a `PostalAddress` (its own `@type`
// wins), like `entity.address`.
const postalAddress = (address) =>
    isPlainObject(address) ? { '@type': 'PostalAddress', ...address } : address

// A URL is made absolute; an `ImageObject` mapping or a list (of URLs or
// mappings) is kept, so the passthrough promise holds for `image` too.
function readImage(image, site) {
    if (Array.isArray(image)) return image.map((item) => absoluteUrl(item, site) || normalizeDates(item))
    if (isPlainObject(image)) return normalizeDates(image)
    return absoluteUrl(image, site)
}

// A string names the venue; a mapping is a `Place` (or the `@type` it sets,
// e.g. `VirtualLocation`) with its keys copied and its address typed.
function readLocation(location, warnAbout) {
    if (location === undefined) return undefined
    if (text(location)) return { '@type': 'Place', name: location }
    if (isPlainObject(location)) {
        const place = { '@type': 'Place', ...normalizeDates(location) }
        if (place.address !== undefined) place.address = postalAddress(place.address)
        return place
    }
    warnAbout('location', location, 'expected a venue name or a mapping')
    return undefined
}

/**
 * The page's Event node, or undefined. A `key` value that is not a mapping,
 * or a mapping without a valid `startDate`, is one warning naming the page
 * and no node; an unparseable `endDate` or `location` is a warning and the
 * field is left out.
 *
 * Fields: `name` (`event.name`, else the page `title`), `startDate` and
 * `endDate` written like the article dates, `location`, `description` (`event.description`,
 * else the page `description`), `image` (`event.image`, else the article
 * image), `organizer` (the site entity), `inLanguage`, `url`. Any other key of
 * the mapping is copied as it is (`eventStatus`, `offers`, `performer`, a
 * subtype as `@type`, …) and may replace a default such as `organizer`;
 * `@id` is fixed and setting it is warned about and dropped.
 *
 * @param {object} meta the page's frontmatter
 * @param {{
 *     key: string,
 *     site: string,
 *     lang?: string,
 *     organizer: object,
 *     image?: string,
 *     onWarning?: (message: string) => void,
 * }} options `organizer` is the entity reference, `image` the page's article image
 * @returns {object | undefined}
 */
export function eventNode(meta, { key, site, lang, organizer, image, onWarning = () => {} }) {
    const event = meta[key]
    const href = meta.href
    if (!isPlainObject(event)) {
        onWarning(`${href}: ignoring ${key}, expected a mapping with at least startDate, got ${show(event)}`)
        return undefined
    }
    const warnAbout = (field, value, why) =>
        onWarning(`${href}: ignoring ${key}.${field} ${show(value)}, ${why}`)

    const { startDate, endDate, location, '@id': id, ...rest } = event
    const start = formatDate(startDate)
    if (start === undefined) {
        onWarning(
            startDate === undefined || startDate === null
                ? `${href}: ignoring ${key}, it has no startDate (e.g. 2026-12-03T19:00:00+01:00)`
                : `${href}: ignoring ${key}, unparseable startDate ${show(startDate)}`,
        )
        return undefined
    }
    if (id !== undefined) warnAbout('@id', id, 'the event node\'s id is fixed')
    const end = formatDate(endDate)
    if (endDate !== undefined && endDate !== null && end === undefined) {
        warnAbout('endDate', endDate, 'not an ISO 8601 date')
    }

    const url = pageUrl(site, href)
    return {
        '@type': 'Event',
        organizer,
        inLanguage: lang,
        url,
        ...normalizeDates(rest),
        '@id': eventNodeId(url),
        name: text(event.name) || text(meta.title),
        description: text(event.description) || text(meta.description),
        image: readImage(event.image, site) || image,
        startDate: start,
        endDate: end,
        location: readLocation(location, warnAbout),
    }
}
