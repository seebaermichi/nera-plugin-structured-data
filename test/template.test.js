import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import pug from 'pug'
import { describe, it, expect } from 'vitest'
import { serialize } from '../src/serialize.js'
import { site } from './helpers.js'

// The published view (`views/index.pug`, include path
// `/vendor/plugin-structured-data/index`) and the command that publishes it.
// Paths are cwd-relative, so this file runs from the package root.

const VIEW = path.resolve('views/index.pug')
const SCRIPT = path.resolve('bin/publish-template.js')
const DEST = 'views/vendor/plugin-structured-data'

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

// The minimum shape publishAllTemplates' project check looks for.
const project = () =>
    site({
        'package.json': JSON.stringify({ name: 'my-site' }),
        'config/app.yaml': 'lang: en\n',
        'pages/index.md': '',
    })

const publish = (cwd, args = []) =>
    execFileSync('node', [SCRIPT, ...args], { cwd, stdio: 'pipe' }).toString()

describe('publish-template command', () => {
    it('publishes index.pug into views/vendor/plugin-structured-data/', () => {
        const root = project()
        publish(root)
        const published = path.join(root, DEST, 'index.pug')
        expect(fs.readFileSync(published, 'utf-8')).toBe(fs.readFileSync(VIEW, 'utf-8'))
        expect(() => pug.compileFile(published)).not.toThrow()
    })

    it('skips an existing directory and leaves the site copy alone', () => {
        const root = project()
        fs.mkdirSync(path.join(root, DEST), { recursive: true })
        fs.writeFileSync(path.join(root, DEST, 'index.pug'), '// mine')
        expect(publish(root)).toMatch(/Skipping/i)
        expect(fs.readFileSync(path.join(root, DEST, 'index.pug'), 'utf-8')).toBe('// mine')
    })

    it('overwrites an existing directory with --force', () => {
        const root = project()
        fs.mkdirSync(path.join(root, DEST), { recursive: true })
        fs.writeFileSync(path.join(root, DEST, 'index.pug'), '// stale')
        publish(root, ['--force'])
        expect(fs.readFileSync(path.join(root, DEST, 'index.pug'), 'utf-8')).toBe(
            fs.readFileSync(VIEW, 'utf-8'),
        )
    })

    it('is the package bin and npm script', () => {
        const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'))
        expect(pkg.bin).toEqual({ 'nera-structured-data': 'bin/publish-template.js' })
        expect(pkg.scripts['publish-template']).toBe('node ./bin/publish-template.js')
        expect(pkg.files).toContain('views')
    })
})
