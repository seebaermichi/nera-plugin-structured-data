import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { publishTemplateSuite } from '@nera-static/test-utils'

// `npm run publish-template` (bin/publish-template.js): the fleet's standard
// cases, run against the real bin in a temporary Nera project.

const root = path.resolve(import.meta.dirname, '..')

publishTemplateSuite({
    root,
    pluginName: 'plugin-structured-data',
    templates: ['index.pug'],
})

describe('publish-template command', () => {
    it('is the package bin and npm script', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'))
        expect(pkg.bin).toEqual({ 'nera-structured-data': 'bin/publish-template.js' })
        expect(pkg.scripts['publish-template']).toBe('node ./bin/publish-template.js')
        expect(pkg.files).toContain('views')
    })
})
