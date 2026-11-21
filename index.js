/**
 * @nera-static/plugin-structured-data — schema.org JSON-LD for every page.
 *
 * Scaffold: the hook returns the pages unchanged until the graph is built.
 * It stays synchronous, and returns an array in every branch, because core
 * drops any other return shape with only a warning.
 *
 * @param {{ app: object, pagesData: Array<{ content: string, meta: object }> }} data
 * @returns {Array<{ content: string, meta: object }>}
 */
export function getMetaData({ pagesData }) {
    return pagesData
}
