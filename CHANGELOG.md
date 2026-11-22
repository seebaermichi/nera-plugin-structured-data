# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
