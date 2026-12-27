// The opt-in Event node: a page whose frontmatter carries an
// `events.key` mapping (default `event`) gets a separate node
// `<pageUrl>#event` next to its page node. Google requires `name`,
// `startDate` and `location` (a `Place` with an `address`); `startDate` is
// the one the plugin cannot invent, so without a valid one there is no node.
// Everything is built into new objects, so the node shares nothing with the
// frontmatter or the entity.

import { formatW3C, toDate } from '@nera-static/plugin-utils/dates'
import { isPlainObject, isText } from '@nera-static/plugin-utils/values'

import { normalizeDates } from './override.js'
import { absoluteUrl, pageUrl } from './urls.js'

/** The default frontmatter key of the event mapping, `events.key`. */
export const DEFAULT_EVENT_KEY = 'event'

export const eventNodeId = (page) => `${page}#event`

// An event date as authored, unlike the article dates, which are written in
// UTC: an offset-less `2026-12-03T19:00` is the venue's wall-clock time, and
// reading it as UTC would move the event by hours. A deliberate variant of
// `formatW3C`, not a copy: `toDate` only validates (a day or time that does
// not exist is refused), and a valid string is kept as written — trimmed, a
// space between date and time made `T` and one before the offset dropped, so
// it is ISO 8601. A `Date` (an unquoted YAML timestamp, already an instant)
// is written by `formatW3C`. Undefined for anything that is not a date.
function eventDate(value) {
    if (toDate(value) === null) return undefined
    if (value instanceof Date) return formatW3C(value)
    return value.trim().replace(/\s+(?=(?:Z|[+-]\d{2}:\d{2})$)/, '').replace(' ', 'T')
}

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
    if (isText(location)) return { '@type': 'Place', name: location }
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
 * `endDate` written as authored (see `eventDate`), `location`, `description` (`event.description`,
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
 *     app?: object,
 *     lang?: string | null,
 *     organizer: object,
 *     image?: string,
 *     onWarning?: (message: string) => void,
 * }} options `app` is the site's `app` (for `short_index_urls`), `organizer` is the entity reference, `image` the page's article image
 * @returns {object | undefined}
 */
export function eventNode(meta, { key, site, app, lang, organizer, image, onWarning = () => {} }) {
    const event = meta[key]
    const href = meta.href
    if (!isPlainObject(event)) {
        onWarning(`${href}: ignoring ${key}, expected a mapping with at least startDate, got ${show(event)}`)
        return undefined
    }
    const warnAbout = (field, value, why) =>
        onWarning(`${href}: ignoring ${key}.${field} ${show(value)}, ${why}`)

    const { startDate, endDate, location, '@id': id, ...rest } = event
    const start = eventDate(startDate)
    if (start === undefined) {
        onWarning(
            startDate === undefined || startDate === null
                ? `${href}: ignoring ${key}, it has no startDate (e.g. 2026-12-03T19:00:00+01:00)`
                : `${href}: ignoring ${key}, unparseable startDate ${show(startDate)}`,
        )
        return undefined
    }
    if (id !== undefined) warnAbout('@id', id, 'the event node\'s id is fixed')
    const end = eventDate(endDate)
    if (endDate !== undefined && endDate !== null && end === undefined) {
        warnAbout('endDate', endDate, 'not an ISO 8601 date')
    }

    const url = pageUrl(site, href, app)
    return {
        '@type': 'Event',
        organizer,
        inLanguage: lang,
        url,
        ...normalizeDates(rest),
        '@id': eventNodeId(url),
        name: [event.name, meta.title].find(isText),
        description: [event.description, meta.description].find(isText),
        image: readImage(event.image, site) || image,
        startDate: start,
        endDate: end,
        location: readLocation(location, warnAbout),
    }
}
