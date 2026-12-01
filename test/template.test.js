import path from 'node:path'
import pug from 'pug'
import { describe, it, expect } from 'vitest'
import { serialize } from '../src/serialize.js'

// The published view (`views/index.pug`, include path
// `/vendor/plugin-structured-data/index`); publishing it is
// test/publish-template.test.js.

const VIEW = path.resolve(import.meta.dirname, '../views/index.pug')

const render = (locals) => pug.renderFile(VIEW, locals)

describe('views/index.pug', () => {
    const structuredData = serialize({
        '@context': 'https://schema.org',
        '@graph': [{ '@id': 'https://example.com/#entity', '@type': 'Organization', name: 'A </script><!-- & B' }],
    })

    it('prints meta.structuredData verbatim in one JSON-LD script tag', () => {
        expect(render({ meta: { structuredData } })).toBe(
            `<script type="application/ld+json">${structuredData}</script>`,
        )
    })

    it('cannot be broken out of by the escaped graph', () => {
        const html = render({ meta: { structuredData } })
        const body = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'))
        expect(body).not.toMatch(/[<>&]/)
        expect(JSON.parse(body)['@graph'][0].name).toBe('A </script><!-- & B')
    })

    it('renders nothing for a page without structured data', () => {
        expect(render({ meta: {} })).toBe('')
        expect(render({ meta: { structuredData: '' } })).toBe('')
        expect(render({})).toBe('')
    })
})
