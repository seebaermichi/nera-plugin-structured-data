// The frontmatter `structured_data` escape hatch (ROADMAP D8). An object is
// shallow-merged over the page node, a `null` value removes a generated key,
// and `false` drops the page's whole JSON-LD block. Malformed input is a
// warning naming the page, after which the page builds as if the key were
// absent. Nothing here throws, and the merge always builds a new object, so
// neither the frontmatter nor another page's node is ever mutated.

import { formatDate } from './dates.js'

/** The frontmatter key of the escape hatch, part of the public contract. */
export const OVERRIDE_KEY = 'structured_data'

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)

const isType = (value) => typeof value === 'string' && value.trim() !== ''

// A node needs a `@type`: a non-empty string, or a non-empty list of them.
const hasType = (node) =>
    Array.isArray(node['@type'])
        ? node['@type'].length > 0 && node['@type'].every(isType)
        : isType(node['@type'])

function describe(value) {
    if (value === null) return 'an empty value'
    if (Array.isArray(value)) return 'a list'
    if (value instanceof Date) return 'a date'
    if (typeof value === 'string') return `the string ${JSON.stringify(value)}`
    return `${typeof value} ${String(value)}`
}

// A YAML date (`startDate: 2026-10-01`) is a `Date`, which JSON.stringify
// would write as `2026-10-01T00:00:00.000Z`; written the D6 way instead, at
// any depth. Everything else is copied as it is, nested objects included,
// into new objects and arrays, so the result shares nothing with the input.
export function normalizeDates(value) {
    if (value instanceof Date) return formatDate(value)
    if (Array.isArray(value)) return value.map(normalizeDates)
    if (isPlainObject(value)) {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, normalizeDates(item)])
        )
    }
    return value
}

/**
 * The page node after the escape hatch.
 *
 * - no `structured_data` → `generated`, unchanged;
 * - `false` → `false`: the caller emits no JSON-LD for the page at all;
 * - an object → its keys shallow-merged over `generated`, or over `scaffold`
 *   (`@id`, `url`, `inLanguage`) on a page without a generated node. A
 *   `null` value removes the key. `@id` is fixed (D3), so the node can never
 *   take the entity's or the website's id: an override of it is warned
 *   about and dropped, the rest still applies;
 * - anything else, or a merge result without `@type` → a warning naming
 *   `href`, and `generated` unchanged.
 *
 * @param {{
 *     override: unknown,
 *     generated?: object,
 *     scaffold: object,
 *     href: string,
 *     onWarning?: (message: string) => void,
 * }} options
 * @returns {object | undefined | false}
 */
export function applyOverride({ override, generated, scaffold, href, onWarning = () => {} }) {
    if (override === undefined) return generated
    if (override === false) return false
    if (!isPlainObject(override)) {
        onWarning(
            `${href}: ignoring ${OVERRIDE_KEY}, expected a map of schema.org properties ` +
                `or false, got ${describe(override)}`
        )
        return generated
    }

    const target = generated || scaffold
    const node = { ...target }
    for (const [key, value] of Object.entries(override)) {
        if (key === '@id') {
            onWarning(
                `${href}: ignoring ${OVERRIDE_KEY}.@id, the page node's id is always ` +
                    `${target['@id']}`
            )
            continue
        }
        if (value === null) delete node[key]
        else node[key] = normalizeDates(value)
    }

    if (!hasType(node)) {
        onWarning(
            `${href}: ignoring ${OVERRIDE_KEY}, the node has no @type; ` +
                `set ${OVERRIDE_KEY}.@type (e.g. Event)`
        )
        return generated
    }
    return node
}
