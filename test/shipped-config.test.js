import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { captureConsole, loadYaml, tempDir, writeFiles } from '@nera-static/test-utils'
import { defaults, loadConfig, normalizeConfig } from '../src/config.js'

// The config/structured-data.yaml the package ships documents the defaults:
// its active lines must be exactly them.

const shipped = path.resolve(import.meta.dirname, '../config/structured-data.yaml')

describe('config/structured-data.yaml', () => {
    it('normalises to exactly the defaults, without a warning', () => {
        const warnings = captureConsole('warn')
        expect(normalizeConfig(loadYaml(shipped))).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('reads as exactly the defaults when a site copies it', () => {
        const warnings = captureConsole('warn')
        const cwd = writeFiles(tempDir(), { 'config/structured-data.yaml': fs.readFileSync(shipped, 'utf8') })
        expect(loadConfig({ cwd })).toEqual(defaults())
        expect(warnings()).toEqual([])
    })
})
