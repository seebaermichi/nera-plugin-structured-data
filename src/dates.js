// ISO 8601 dates for `datePublished`/`dateModified` (ROADMAP D6). Core
// parses an unquoted frontmatter date (`date: 2026-10-01`) into a `Date` at
// UTC midnight and leaves a quoted one a string; `createdAt` may also be the
// file's birthtime, a `Date` with a time. Nothing here reads the local time
// zone, so the same site gives the same output on every machine.

/** Frontmatter keys for `datePublished`, first present wins (D6). */
export const PUBLISHED_KEYS = ['date', 'datePublished', 'createdAt']

/** Frontmatter keys for `dateModified`, first present wins (D6). */
export const MODIFIED_KEYS = ['updatedAt', 'updated', 'lastmod']

// `2026-10-01`, optionally followed by a time (`T` or a space) with optional
// seconds, fraction and offset. A time without an offset is kept as written:
// parsing it would read it in the build machine's time zone.
const ISO_STRING =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/

const pad = (number) => String(number).padStart(2, '0')

function isRealDay(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function formatString(value) {
    const text = value.trim()
    const match = ISO_STRING.exec(text)
    if (!match) return undefined
    const [, year, month, day, hours, minutes, seconds] = match.map((part) => part && Number(part))
    if (!isRealDay(year, month, day)) return undefined
    if (hours !== undefined && (hours > 23 || minutes > 59 || (seconds !== undefined && seconds > 59))) {
        return undefined
    }
    return text.replace(' ', 'T')
}

function formatDateObject(date) {
    if (Number.isNaN(date.getTime())) return undefined
    const midnight =
        date.getUTCHours() === 0 &&
        date.getUTCMinutes() === 0 &&
        date.getUTCSeconds() === 0 &&
        date.getUTCMilliseconds() === 0
    if (!midnight) return date.toISOString()
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * A frontmatter date as ISO 8601: a `Date` at UTC midnight as `YYYY-MM-DD`,
 * any other `Date` as a full ISO string, an ISO 8601 string as written (a
 * space between date and time becomes `T`). Undefined for anything else —
 * an invalid `Date`, a non-ISO string, a number.
 *
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function formatDate(value) {
    if (value instanceof Date) return formatDateObject(value)
    if (typeof value === 'string') return formatString(value)
    return undefined
}

/**
 * An article date with a time and a time zone, which Google's Article
 * docs ask for ("Invalid date/time value", "Missing time zone" otherwise).
 * A plain day (`2026-10-01`, what YAML makes of an unquoted date: UTC
 * midnight) becomes `2026-10-01T00:00:00Z`; everything else is unchanged,
 * so an authored time without an offset is kept as written.
 *
 * @param {string | undefined} formatted the result of `formatDate`
 * @returns {string | undefined}
 */
export const withTime = (formatted) =>
    typeof formatted === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(formatted)
        ? `${formatted}T00:00:00Z`
        : formatted

const isPresent = (value) =>
    value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '')

/**
 * The first of `keys` whose value in `meta` is present (not undefined, null
 * or blank), or undefined when none is.
 *
 * @param {object} meta
 * @param {string[]} keys
 * @returns {string | undefined}
 */
export const presentKey = (meta, keys) => keys.find((name) => isPresent(meta?.[name]))

/**
 * The first of `keys` present in `meta`, formatted. That key decides: an
 * unparseable value calls `onInvalid(key, value)` and gives undefined, so
 * the field is left out rather than taken from a later key.
 *
 * @param {object} meta
 * @param {string[]} keys
 * @param {(key: string, value: unknown) => void} [onInvalid]
 * @returns {string | undefined}
 */
export function pickDate(meta, keys, onInvalid = () => {}) {
    const key = presentKey(meta, keys)
    if (key === undefined) return undefined
    const formatted = formatDate(meta[key])
    if (formatted === undefined) onInvalid(key, meta[key])
    return formatted
}
