import { describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config.js'
import { eventNode } from '../src/event.js'
import { createGraphBuilder } from '../src/graph.js'
import { serialize } from '../src/serialize.js'

const SITE = 'https://example.com'
const ENTITY_ID = 'https://example.com/#entity'
const config = { entity: { type: 'ProfessionalService', name: 'Example GmbH' } }

// The graph as a site receives it: built, serialised, parsed back.
function emit(meta, { raw = config, onWarning } = {}) {
    const build = createGraphBuilder({
        config: normalizeConfig(raw),
        site: SITE,
        app: { lang: 'en', name: 'Example' },
        onWarning,
    })
    const graph = build(meta)
    return graph && JSON.parse(serialize(graph))
}

const eventOf = (graph) => graph['@graph'].find((item) => item['@id'].endsWith('#event'))

const page = {
    layout: 'pages/default.pug',
    href: '/events/meetup.html',
    title: 'Nera meetup',
    description: 'An evening about static sites.',
}

describe('the Event node', () => {
    it('is built from an object location, with every field and its own id', () => {
        const meta = {
            ...page,
            image: '/img/meetup.jpg',
            event: {
                startDate: '2026-12-03T19:00:00+01:00',
                endDate: new Date(Date.UTC(2026, 11, 4)),
                location: {
                    name: 'Example Hall',
                    address: { streetAddress: 'Example Street 1', addressLocality: 'Berlin', addressCountry: 'DE' },
                },
            },
        }
        const graph = emit(meta)
        expect(graph['@graph'].map((item) => item['@id'])).toEqual([
            ENTITY_ID,
            'https://example.com/#website',
            'https://example.com/events/meetup.html#event',
        ])
        expect(eventOf(graph)).toEqual({
            '@id': 'https://example.com/events/meetup.html#event',
            '@type': 'Event',
            description: 'An evening about static sites.',
            endDate: '2026-12-04',
            image: 'https://example.com/img/meetup.jpg',
            inLanguage: 'en',
            location: {
                '@type': 'Place',
                address: {
                    '@type': 'PostalAddress',
                    addressCountry: 'DE',
                    addressLocality: 'Berlin',
                    streetAddress: 'Example Street 1',
                },
                name: 'Example Hall',
            },
            name: 'Nera meetup',
            organizer: { '@id': ENTITY_ID },
            startDate: '2026-12-03T19:00:00+01:00',
            url: 'https://example.com/events/meetup.html',
        })
    })

    it('turns a string location into a Place name and keeps a text address and an explicit @type', () => {
        expect(eventOf(emit({ ...page, event: { startDate: '2026-12-03', location: 'Example Hall' } })).location)
            .toEqual({ '@type': 'Place', name: 'Example Hall' })
        const location = { '@type': 'EventVenue', name: 'Hall', address: 'Example Street 1, Berlin' }
        expect(eventOf(emit({ ...page, event: { startDate: '2026-12-03', location } })).location)
            .toEqual({ '@type': 'EventVenue', name: 'Hall', address: 'Example Street 1, Berlin' })
    })

    it('lets the mapping name and describe the event, and copies any other key', () => {
        const event = {
            '@type': 'MusicEvent',
            name: 'Release party',
            description: 'Music.',
            image: 'https://cdn.example.org/party.jpg',
            startDate: '2026-12-03',
            eventStatus: 'https://schema.org/EventScheduled',
            offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR', validFrom: new Date(Date.UTC(2026, 10, 1)) },
        }
        const node = eventOf(emit({ ...page, images: { image: { og: { src: '/img/og.jpg' } } }, event }))
        expect(node).toMatchObject({
            '@type': 'MusicEvent',
            name: 'Release party',
            description: 'Music.',
            image: 'https://cdn.example.org/party.jpg',
            eventStatus: 'https://schema.org/EventScheduled',
            offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR', validFrom: '2026-11-01' },
        })
    })

    it('takes the D7 image when the mapping has none', () => {
        const meta = { ...page, image: '/img/a.jpg', images: { image: { og: { src: '/img/og.jpg' } } }, event: { startDate: '2026-12-03' } }
        expect(eventOf(emit(meta)).image).toBe('https://example.com/img/og.jpg')
    })

    it('keeps an ImageObject mapping or a list as the event image', () => {
        const object = { '@type': 'ImageObject', url: 'https://cdn.example.org/a.jpg', width: 1200 }
        expect(eventOf(emit({ ...page, event: { startDate: '2026-12-03', image: object } })).image).toEqual(object)
        const list = ['/img/a.jpg', { '@type': 'ImageObject', url: 'https://cdn.example.org/b.jpg' }]
        expect(eventOf(emit({ ...page, event: { startDate: '2026-12-03', image: list } })).image).toEqual([
            'https://example.com/img/a.jpg',
            { '@type': 'ImageObject', url: 'https://cdn.example.org/b.jpg' },
        ])
    })

    it('sits next to the page node, which the escape hatch still targets', () => {
        const meta = { ...page, is_blog_en: true, date: '2026-11-01', structured_data: { headline: 'Better' }, event: { startDate: '2026-12-03' } }
        const graph = emit(meta)
        expect(graph['@graph'].map((item) => item['@type'])).toEqual(['ProfessionalService', 'WebSite', 'BlogPosting', 'Event'])
        expect(graph['@graph'][2].headline).toBe('Better')
        expect(eventOf(graph).name).toBe('Nera meetup')
    })

    it('honours a custom events.key and ignores the default key then', () => {
        const raw = { ...config, events: { key: 'happening' } }
        expect(eventOf(emit({ ...page, happening: { startDate: '2026-12-03' } }, { raw }))).toBeDefined()
        const onWarning = vi.fn()
        expect(eventOf(emit({ ...page, event: 'something else' }, { raw, onWarning }))).toBeUndefined()
        expect(onWarning).not.toHaveBeenCalled()
    })

    it('is dropped with the rest by structured_data: false', () => {
        expect(emit({ ...page, structured_data: false, event: { startDate: '2026-12-03' } })).toBeUndefined()
    })
})

describe('malformed events', () => {
    const warned = (meta) => {
        const onWarning = vi.fn()
        const graph = emit(meta, { onWarning })
        return { event: eventOf(graph), graph, messages: onWarning.mock.calls.map(([message]) => message) }
    }

    it('gives no node and one warning without a startDate', () => {
        const { event, graph, messages } = warned({ ...page, event: { location: 'Hall' } })
        expect(event).toBeUndefined()
        expect(graph['@graph']).toHaveLength(2)
        expect(messages).toEqual([
            '/events/meetup.html: ignoring event, it has no startDate (e.g. 2026-12-03T19:00:00+01:00)',
        ])
    })

    it('gives no node and one warning for an unparseable startDate', () => {
        const { event, messages } = warned({ ...page, event: { startDate: 'next Friday', endDate: 'never' } })
        expect(event).toBeUndefined()
        expect(messages).toEqual(['/events/meetup.html: ignoring event, unparseable startDate "next Friday"'])
    })

    it('writes startDate and endDate as authored, not in UTC', () => {
        for (const [startDate, endDate] of [
            ['2026-12-03T19:00', '2026-12-03T22:30'],
            ['2026-12-03', '2026-12-04'],
            ['2026-12-03T19:00:00+01:00', '2026-12-03T22:00:00.5-05:00'],
        ]) {
            const node = eventOf(emit({ ...page, event: { startDate, endDate } }))
            expect([node.startDate, node.endDate]).toEqual([startDate, endDate])
        }
        const spaced = eventOf(emit({ ...page, event: { startDate: ' 2026-12-03 19:00 +01:00 ' } }))
        expect(spaced.startDate).toBe('2026-12-03T19:00+01:00')
        const spacedOffset = eventOf(emit({ ...page, event: { startDate: '2026-12-03T19:00 +01:00' } }))
        expect(spacedOffset.startDate).toBe('2026-12-03T19:00+01:00')
        const instant = eventOf(emit({ ...page, event: { startDate: new Date(Date.UTC(2026, 11, 3, 18)) } }))
        expect(instant.startDate).toBe('2026-12-03T18:00:00Z')
    })

    it('gives no node and one warning for a startDate that does not exist', () => {
        for (const startDate of ['2026-02-30T19:00', '2026-12-03T24:00', '2026-12-03T19:00+0100', new Date('nope')]) {
            const { event, messages } = warned({ ...page, event: { startDate } })
            expect(event).toBeUndefined()
            expect(messages).toHaveLength(1)
            expect(messages[0]).toMatch(/^\/events\/meetup\.html: ignoring event, unparseable startDate /)
        }
    })

    it('gives no node and one warning for an event that is not a mapping', () => {
        for (const value of ['2026-12-03', true, ['x'], null, new Date(Date.UTC(2026, 11, 3))]) {
            const { event, messages } = warned({ ...page, event: value })
            expect(event, String(value)).toBeUndefined()
            expect(messages).toHaveLength(1)
            expect(messages[0]).toMatch(
                /^\/events\/meetup\.html: ignoring event, expected a mapping with at least startDate, got /,
            )
        }
    })

    it('leaves out an unparseable endDate or location and keeps the node', () => {
        const { event, messages } = warned({ ...page, event: { startDate: '2026-12-03', endDate: 'later', location: 42 } })
        expect(event.startDate).toBe('2026-12-03')
        expect(event).not.toHaveProperty('endDate')
        expect(event).not.toHaveProperty('location')
        expect(messages).toEqual([
            '/events/meetup.html: ignoring event.endDate "later", not an ISO 8601 date',
            '/events/meetup.html: ignoring event.location 42, expected a venue name or a mapping',
        ])
    })

    it('keeps its own @id', () => {
        const { event, messages } = warned({ ...page, event: { startDate: '2026-12-03', '@id': ENTITY_ID } })
        expect(event['@id']).toBe('https://example.com/events/meetup.html#event')
        expect(messages).toEqual([
            `/events/meetup.html: ignoring event.@id "${ENTITY_ID}", the event node's id is fixed`,
        ])
    })
})

describe('eventNode', () => {
    it('shares no object with the frontmatter', () => {
        const address = { streetAddress: 'Example Street 1' }
        const offers = { price: 0 }
        const meta = { ...page, event: { startDate: '2026-12-03', location: { name: 'Hall', address }, offers } }
        const organizer = { '@id': ENTITY_ID }
        const node = eventNode(meta, { key: 'event', site: SITE, organizer })
        expect(node.location).not.toBe(meta.event.location)
        expect(node.location.address).not.toBe(address)
        expect(node.offers).not.toBe(offers)
        node.location.address.streetAddress = 'Changed'
        expect(address.streetAddress).toBe('Example Street 1')
        expect(address).not.toHaveProperty('@type')
    })
})
