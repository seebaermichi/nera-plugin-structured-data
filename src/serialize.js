// Safe, deterministic serialisation of the JSON-LD graph (ROADMAP D1).
// The result is printed with Pug's unescaped `!=` inside
// `<script type="application/ld+json">`, so it must never contain a
// character that could end the script element or open a comment there.

// `<`, `>` and `&` cover `</script>`, `<!--` and `-->`; U+2028/U+2029 are
// escaped too, so the string also stays valid if a site ever reads it as
// JavaScript. Each becomes its `\uXXXX` escape, which JSON decodes back.
const UNSAFE = /[<>&\u2028\u2029]/g

const escapeChar = (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`

// Only plain objects are recursed into and sorted; anything else (a string,
// a number, a boolean) is a leaf JSON.stringify writes as is.
const isPlainObject = (value) => {
    if (value === null || typeof value !== 'object') return false
    const proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

const isEmpty = (value) =>
    value === undefined ||
    value === null ||
    // JSON.stringify writes NaN and Infinity as `null`.
    (typeof value === 'number' && !Number.isFinite(value)) ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0) ||
    (isPlainObject(value) && Object.keys(value).length === 0)

/**
 * A copy of `value` without empty fields — `undefined`, `null`, blank
 * strings, non-finite numbers, and arrays or objects that are empty once their own empty
 * members are gone — with every object's keys in code-unit order, so the
 * same graph serialises to the same bytes however it was assembled.
 * `false` and `0` are values, not empty. Returns undefined when nothing is
 * left.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
export function compact(value) {
    if (Array.isArray(value)) {
        const items = value.map(compact).filter((item) => !isEmpty(item))
        return items.length ? items : undefined
    }
    if (isPlainObject(value)) {
        const out = {}
        for (const key of Object.keys(value).sort()) {
            const item = compact(value[key])
            if (!isEmpty(item)) out[key] = item
        }
        return Object.keys(out).length ? out : undefined
    }
    return isEmpty(value) ? undefined : value
}

/**
 * Escapes `<`, `>`, `&`, U+2028 and U+2029 in a JSON string as `\uXXXX`.
 * Inside JSON these only occur within string literals, where the escape is
 * equivalent, so `JSON.parse` returns the original values.
 *
 * @param {string} json
 * @returns {string}
 */
export function escapeJson(json) {
    return json.replace(UNSAFE, escapeChar)
}

/**
 * The compacted, key-sorted, escaped JSON for `value`, or undefined when
 * nothing is left to emit (the caller then sets no `meta.structuredData`).
 *
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function serialize(value) {
    const data = compact(value)
    return data === undefined ? undefined : escapeJson(JSON.stringify(data))
}
