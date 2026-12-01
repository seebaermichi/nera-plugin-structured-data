#!/usr/bin/env node

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { publishAllTemplates } from '@nera-static/plugin-utils'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pluginName = 'plugin-structured-data'
const sourceDir = path.resolve(__dirname, '../views/')
const force = process.argv.includes('--force')

const result = publishAllTemplates({
    pluginName,
    sourceDir,
    force,
})

process.exit(result ? 0 : 1)
