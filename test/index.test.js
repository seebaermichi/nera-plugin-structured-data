import { describe, expect, it } from 'vitest'
import * as plugin from '../index.js'

describe('plugin hooks', () => {
    it('exports a synchronous getMetaData', () => {
        expect(typeof plugin.getMetaData).toBe('function')
        expect(plugin.getMetaData.constructor.name).toBe('Function')
    })

    it('returns the pages as an array, unchanged', () => {
        const pagesData = [{ content: '<p>Hi</p>', meta: { layout: 'pages/default.pug', href: '/index.html' } }]
        const result = plugin.getMetaData({ app: { lang: 'en' }, pagesData })
        expect(Array.isArray(result)).toBe(true)
        expect(result).toEqual([{ content: '<p>Hi</p>', meta: { layout: 'pages/default.pug', href: '/index.html' } }])
    })

    it('returns an empty array for a site without pages', () => {
        expect(plugin.getMetaData({ app: {}, pagesData: [] })).toEqual([])
    })
})
