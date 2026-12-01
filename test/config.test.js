import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    articleKey,
    defaults,
    loadConfig,
    localize,
    normalizeConfig,
    resolveConfig,
} from '../src/config.js'
import { site } from './helpers.js'

let warn
beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => warn.mockRestore())

const warnings = () => warn.mock.calls.map((call) => call.join(' '))

describe('normalizeConfig', () => {
    it('gives the defaults for a missing or empty file', () => {
        const expected = {
            entity: { type: 'Organization' },
            website: {},
            articles: { key: 'is_blog_{lang}', type: 'BlogPosting' },
            events: { key: 'event' },
            breadcrumbs: false,
        }
        expect(normalizeConfig({})).toEqual(expected)
        expect(normalizeConfig(null)).toEqual(expected)
        expect(normalizeConfig(undefined)).toEqual(expected)
        expect(defaults()).toEqual(expected)
        expect(warnings()).toEqual([])
    })

    it('keeps the defaults for a block or key left empty', () => {
        expect(
            normalizeConfig({ entity: null, website: null, articles: { key: null }, breadcrumbs: null }),
        ).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('reads every typed key', () => {
        const entity = {
            type: 'ProfessionalService',
            name: 'Example',
            url: '/',
            logo: '/logo.png',
            image: '/office.jpg',
            description: { de: 'Beschreibung', en: 'Description' },
            email: 'hello@example.com',
            telephone: '+49 30 1',
            address: { streetAddress: 'Street 1', addressLocality: { de: 'Berlin', en: 'Berlin' } },
            same_as: ['https://github.com/example'],
            area_served: ['Berlin', { de: 'Brandenburg', en: 'Brandenburg' }],
            opening_hours: 'Mo-Fr 09:00-17:00',
            properties: { founder: { '@type': 'Person', name: 'Jane' } },
        }
        const config = normalizeConfig({
            entity,
            website: { name: 'Site' },
            articles: { key: 'post', type: 'Article' },
            events: { key: 'happening' },
            breadcrumbs: true,
        })
        expect(config.breadcrumbs).toBe(true)
        expect(config.entity).toEqual({ ...entity, opening_hours: ['Mo-Fr 09:00-17:00'] })
        expect(config.website).toEqual({ name: 'Site' })
        expect(config.articles).toEqual({ key: 'post', type: 'Article' })
        expect(config.events).toEqual({ key: 'happening' })
        expect(warnings()).toEqual([])
    })

    it('normalises a single same_as, area_served or opening_hours string to a list', () => {
        const { entity } = normalizeConfig({ entity: { same_as: 'https://a', area_served: 'Berlin', opening_hours: 'Mo' } })
        expect(entity.same_as).toEqual(['https://a'])
        expect(entity.area_served).toEqual(['Berlin'])
        expect(entity.opening_hours).toEqual(['Mo'])
    })

    it('accepts a list of types', () => {
        expect(normalizeConfig({ entity: { type: ['Organization', 'LocalBusiness'] } }).entity.type)
            .toEqual(['Organization', 'LocalBusiness'])
    })

    it('warns about and drops invalid values, keeping the defaults', () => {
        const config = normalizeConfig({
            entity: { type: 42, name: ['x'], same_as: [1], address: [], properties: 'x', description: { de: 3 } },
            articles: { key: '', type: {} },
            events: { key: true },
            breadcrumbs: 'yes',
        })
        expect(config).toEqual(defaults())
        expect(warnings()).toHaveLength(10)
        expect(warnings()[9]).toContain('breadcrumbs "yes"')
        expect(warnings().every((line) => line.startsWith('⚠️ plugin-structured-data: config/structured-data.yaml: ignoring invalid'))).toBe(true)
        expect(warnings()[0]).toContain('entity.type 42')
    })

    it('warns about unknown keys', () => {
        normalizeConfig({ entitty: {}, entity: { nmae: 'x' } })
        expect(warnings()).toEqual([
            '⚠️ plugin-structured-data: config/structured-data.yaml: ignoring unknown key "entitty"',
            '⚠️ plugin-structured-data: config/structured-data.yaml: ignoring unknown key "entity.nmae"',
        ])
    })

    it('warns and uses the defaults for a non-mapping', () => {
        expect(normalizeConfig(['x'])).toEqual(defaults())
        expect(normalizeConfig({ entity: 'Example' })).toEqual(defaults())
        expect(warnings()).toHaveLength(2)
    })
})

describe('loadConfig', () => {
    it('reads the site file lazily from the cwd', () => {
        const cwd = site({ 'config/structured-data.yaml': 'entity:\n    name: Example\n' })
        expect(loadConfig({ cwd }).entity).toEqual({ type: 'Organization', name: 'Example' })
        fs.writeFileSync(path.join(cwd, 'config/structured-data.yaml'), 'entity:\n    name: Changed\n')
        expect(loadConfig({ cwd }).entity.name).toBe('Changed')
    })

    it('honours app.folders.config', () => {
        const cwd = site({ 'conf/structured-data.yaml': 'entity:\n    name: Conf\n' })
        expect(loadConfig({ cwd, app: { folders: { config: 'conf' } } }).entity.name).toBe('Conf')
    })

    it('gives the defaults without a file, with no warning', () => {
        expect(loadConfig({ cwd: site() })).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('reads the shipped config/structured-data.yaml as exactly the defaults', () => {
        const shipped = fs.readFileSync(path.resolve('config/structured-data.yaml'), 'utf8')
        const cwd = site({ 'config/structured-data.yaml': shipped })
        expect(loadConfig({ cwd })).toEqual(defaults())
        expect(warnings()).toEqual([])
    })
})

describe('localize', () => {
    it('returns a string as is', () => {
        expect(localize('Text', 'de', 'en')).toBe('Text')
    })

    it('picks the page language, else the site language', () => {
        const value = { de: 'Hallo', en: 'Hello' }
        expect(localize(value, 'de', 'en')).toBe('Hallo')
        expect(localize(value, 'es', 'en')).toBe('Hello')
        expect(localize(value, undefined, 'de')).toBe('Hallo')
    })

    it('gives undefined when no language matches', () => {
        expect(localize({ de: 'Hallo' }, 'es', 'fr')).toBeUndefined()
        expect(localize({ de: 'Hallo' }, undefined, undefined)).toBeUndefined()
        expect(localize(undefined, 'de')).toBeUndefined()
    })
})

describe('articleKey', () => {
    it('fills in the language', () => {
        expect(articleKey('is_blog_{lang}', 'de')).toBe('is_blog_de')
        expect(articleKey('post', 'de')).toBe('post')
    })

    it('drops {lang} and its separator without a language', () => {
        expect(articleKey('is_blog_{lang}', undefined)).toBe('is_blog')
        expect(articleKey('blog-{lang}', '')).toBe('blog')
    })
})

describe('resolveConfig', () => {
    const config = normalizeConfig({
        entity: {
            name: { de: 'Beispiel GmbH', en: 'Example Ltd.' },
            description: { de: 'Webentwicklung', en: 'Web development' },
            address: { streetAddress: 'Straße 1', addressCountry: { de: 'Deutschland', en: 'Germany' } },
            area_served: ['Berlin', { de: 'Brandenburg (de)', en: 'Brandenburg (en)' }],
        },
    })

    it('resolves every per-language value for the page language', () => {
        const resolved = resolveConfig(config, { lang: 'de', app: { lang: 'en', name: 'Site' } })
        expect(resolved.entity.name).toBe('Beispiel GmbH')
        expect(resolved.entity.description).toBe('Webentwicklung')
        expect(resolved.entity.address).toEqual({ streetAddress: 'Straße 1', addressCountry: 'Deutschland' })
        expect(resolved.entity.area_served).toEqual(['Berlin', 'Brandenburg (de)'])
        expect(resolved.entity.type).toBe('Organization')
        expect(resolved.articles).toEqual({ key: 'is_blog_de', type: 'BlogPosting' })
        expect(resolved.events).toEqual({ key: 'event' })
    })

    it('falls back to the site language', () => {
        const resolved = resolveConfig(config, { lang: 'es', app: { lang: 'en' } })
        expect(resolved.entity.name).toBe('Example Ltd.')
        expect(resolved.entity.address.addressCountry).toBe('Germany')
    })

    it('falls back to app.name for the entity name', () => {
        const unnamed = normalizeConfig({})
        expect(resolveConfig(unnamed, { lang: 'en', app: { name: 'Site' } }).entity.name).toBe('Site')
        expect(resolveConfig(unnamed, { lang: 'en', app: { name: '  ' } }).entity.name).toBeUndefined()
        expect(resolveConfig(unnamed, { lang: 'en', app: {} }).entity.name).toBeUndefined()
        const named = normalizeConfig({ entity: { name: 'Example Ltd.' } })
        expect(resolveConfig(named, { lang: 'en', app: { name: 'Site' } }).entity.name).toBe('Example Ltd.')
    })

    it('prefers the per-language entity name, then app.name when the map has no entry', () => {
        const site = { lang: 'fr', name: 'Site' }
        expect(resolveConfig(config, { lang: 'de', app: site }).entity.name).toBe('Beispiel GmbH')
        expect(resolveConfig(config, { lang: 'es', app: site }).entity.name).toBe('Site')
    })

    it('falls back to app.name for the website name', () => {
        expect(resolveConfig(config, { lang: 'en', app: { name: 'Site' } }).website.name).toBe('Site')
        const named = normalizeConfig({ website: { name: { de: 'Seite', en: 'Site EN' } } })
        expect(resolveConfig(named, { lang: 'de', app: { name: 'Site' } }).website.name).toBe('Seite')
        expect(resolveConfig(config, { lang: 'en', app: {} }).website.name).toBeUndefined()
    })

    it('leaves missing keys undefined, never null or empty strings', () => {
        const resolved = resolveConfig(normalizeConfig({}), { lang: 'en', app: {} })
        for (const value of Object.values(resolved.entity)) {
            if (value !== undefined) expect(value).toBe('Organization')
        }
    })
})
