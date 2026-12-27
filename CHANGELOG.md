# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.1.0] - 2026-12-27

### Added

-   `short_index_urls: true` in `config/app.yaml` names every index page by its folder URL: `https://example.com/` instead of `https://example.com/index.html`, `/de/` instead of `/de/index.html`, in `url`, `mainEntityOfPage`, the breadcrumb `item`s and every `@id` built from the page URL. With the key the `@id`s of index pages change (`…/de/index.html#page` becomes `…/de/#page`); a breadcrumb trail keeps its entries. Without the key, or with any value but `true`, the output stays as it is. `@nera-static/plugin-sitemap` reads the same key from 1.3.0 on.

### Changed

-   Requires `@nera-static/plugin-utils` `^1.18.0` (was `^1.10.0`).

## [2.0.0] - 2026-12-01

### Changed

-   **BREAKING**: `datePublished` comes from the first of `date`, `datePublished` and `published` that holds a date, the date keys every Nera plugin reads. `createdAt` is no longer read: core fills it from the file's creation time when the frontmatter has none, and on CI that dated every post to the build. A post with only `createdAt` now gets no `datePublished` and no `dateModified`.
-   **BREAKING**: `dateModified` comes from the first of `updated`, `updatedAt`, `lastmod` and `dateModified` that holds a date (was `updatedAt`, `updated`, `lastmod`), else from `datePublished`.
-   **BREAKING**: `datePublished` and `dateModified` are written in UTC without milliseconds: `2026-10-08T09:30:00+02:00` becomes `2026-10-08T07:30:00Z`, and a time without an offset is read as UTC (`2026-10-08 09:30` → `2026-10-08T09:30:00Z`); 1.x kept such strings as written. A day alone is still `2026-10-01T00:00:00Z`.
-   **BREAKING**: page URLs (`url`, `mainEntityOfPage`, every `@id`, the breadcrumb `item`s) and URL paths from the config and frontmatter (`/img/logo.png`) are percent-encoded, like the `<loc>` of `@nera-static/plugin-sitemap`: `/blog/über uns.html` becomes `/blog/%C3%BCber%20uns.html`, and `base_path` is encoded too. Plain ASCII paths are unchanged. For a path outside ASCII the URL now differs from the canonical link of `@nera-static/plugin-canonical-links` 2.2.4 and older, which writes it unencoded, until canonical-links encodes the same way.
-   **BREAKING**: Node.js 22.12.0 or later (was `^20.19.0 || >=22.0.0`), like `@nera-static/core`.
-   A date key whose value is not a date prints a warning and the next key is tried; 1.x left the field out. An unusable update key therefore no longer drops `dateModified`: it falls back to `datePublished`.
-   An event's `startDate` or `endDate` with an offset without a colon (`+0100`) is no longer a date, so the event is left out with a warning, as for any other unparseable `startDate`. Event dates are otherwise written as authored, as before.
-   A YAML date inside `structured_data` or among an event's extra keys is written without milliseconds (`2026-12-03T18:30:00Z`, was `…T18:30:00.000Z`).
-   Generic helpers (values, language, URLs, dates, the config reader and the logger) come from `@nera-static/plugin-utils` ^1.10.0. Config warnings take the shared wording: `config/structured-data.yaml: invalid entity.name ["x"], ignoring it` (was `ignoring invalid entity.name …`), `ignoring unknown key entity."nmae"`, `ignoring entity, expected a mapping`. A date warning reads `/blog/hello.html: ignoring date "soon", expected a date like 2026-10-01 or 2026-10-01T09:30:00Z`.
-   The config file is read from the folder `folders.config` in `config/app.yaml` names, when it is set.
-   README in the canonical outline of a Nera plugin: Configuration before the feature sections, new Styling and Warnings sections, Links dropped. Lint runs `nera-stan`, the tests use `@nera-static/test-utils`.

### Fixed

-   Keys every JavaScript object inherits, such as `constructor:` or `toString:`, in `config/structured-data.yaml` warn as unknown keys, at the top level and in every block; 1.x took them for known keys.
-   A page or site `lang` with surrounding whitespace is trimmed (for `inLanguage`, the article key `is_blog_{lang}` and the breadcrumb trail), and a blank one counts as absent.
-   An `origin` with surrounding whitespace is trimmed; 1.x wrote it into every URL and `@id`.

### Removed

-   `index.js` exports only the `getMetaData` hook; `NO_ENTITY_HINT` and `NO_ORIGIN_HINT` are gone from the package entry.

### Migration from v1.x

Give every post a date key: `createdAt` is no longer read.

```yaml
# before
createdAt: 2026-10-01
# after
date: 2026-10-01
```

Write a time with its offset if the UTC form matters to you; `2026-10-08T09:30:00+02:00` is now written as `2026-10-08T07:30:00Z`, the same moment. Event dates keep their authored form; write an offset with a colon (`+01:00`, not `+0100`). If you compare the JSON-LD `url` with the canonical link on pages whose path is not plain ASCII, expect the percent-encoded form. Update Node.js to 22.12.0 or later.

## [1.1.2] - 2026-11-22

### Fixed

-   README: a "Checking the output" section names the `seo-jsonld` rule of `@nera-static/validate` 1.8.0, which `nera check` and `nera build --check` run: it warns on an empty `application/ld+json` block, invalid JSON or a missing `@context`, but checks no schema.org vocabulary, so the Schema Markup Validator and Rich Results Test links moved there. The escape hatch section points to it.

## [1.1.1] - 2026-11-22

### Fixed

-   README: a business lists the products or services it maintains as `brand` → `Brand` under `entity.properties`, not `owns` → `Product`. Google's Rich Results Test checks every `Product` as a product snippet and reports it as invalid without `offers`, `review` or `aggregateRating`. The freelancer example shows a `brand` entry.

## [1.1.0] - 2026-11-22

### Changed

-   `entity.name` defaults to `name` in `config/app.yaml`, like `website.name` already did, so a site without `config/structured-data.yaml` or without `entity.name` gets an `Organization` named after the site instead of no output. A per-language `entity.name` without an entry for the page's language (or `app.lang`) falls back the same way. The hint now fires only when neither name is set, and says so.

## [1.0.1] - 2026-11-22

### Fixed

-   `datePublished` and `dateModified` carry a time and a time zone: a date without a time (`2026-10-01`) is written as `2026-10-01T00:00:00Z` instead of `2026-10-01`. Google's Rich Results Test flagged the date-only form as an invalid date/time value with a missing time zone. `Event` dates are unchanged.
-   README: a time without an offset needs one to satisfy Google, and a `LocalBusiness` should set `image` and `priceRange` (via `properties`) to avoid Google's "missing field" warnings.

## [1.0.0] - 2026-11-21

### Added

-   First release. One schema.org JSON-LD `@graph` per rendered page, stored as the escaped string `meta.structuredData` and printed by the published view `views/index.pug` (include path `/vendor/plugin-structured-data/index`, published with `npx nera-structured-data`, `--force` to overwrite).
-   The site entity (`Organization`, a `LocalBusiness` subtype such as `ProfessionalService`, or `Person`) and the `WebSite` node on every page, and a `BlogPosting` on pages whose frontmatter sets `is_blog_{lang}` (configurable as `articles.key` and `articles.type`). Ids are `<site>/#entity`, `<site>/#website` and `<page URL>#page`.
-   `config/structured-data.yaml` with the `entity` keys `type`, `name`, `url`, `logo`, `image`, `description`, `email`, `telephone`, `address`, `same_as`, `area_served`, `opening_hours` and the `properties` passthrough, plus `website.name`; text values may be maps keyed by language.
-   Absolute URLs from `origin` in `config/app.yaml` (else `app_origin` in `config/canonical-links.yaml`) that honour `base_path` and equal the canonical URL `@nera-static/plugin-canonical-links` writes.
-   ISO 8601 `datePublished` (`date`, `datePublished`, `createdAt`) and `dateModified` (`updatedAt`, `updated`, `lastmod`, else `datePublished`), and the article image from `@nera-static/plugin-images` or frontmatter `image`.
-   An opt-in `Event` node `<page URL>#event` from a frontmatter `event:` mapping (key configurable as `events.key`): `name`, `startDate` (required), `endDate`, `location` as a `Place`, `description`, `image`, `organizer` (the site entity), `inLanguage`, `url`, and any other key copied as it is.
-   An opt-in `BreadcrumbList` `<page URL>#breadcrumbs` with `breadcrumbs: true`: the titled index pages of the page's folders in its language, shallowest first, then the page itself, each with `position`, `name` and an absolute `item` URL; left out below two items.
-   The frontmatter `structured_data` escape hatch: a mapping is merged over the page's node (`null` removes a key), `false` drops the page's structured data; malformed input is a build warning.
-   Without the config file, `entity.name` or an origin, one hint per build and no output.
