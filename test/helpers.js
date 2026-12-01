import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'

// Every dir `site` creates, removed once the importing test file is done.
const created = []

afterAll(() => {
    for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

/**
 * A throwaway site root in the OS temp dir with the given files
 * (`{ 'config/x.yaml': '…' }`), removed after the test file. The real path,
 * because on macOS the tmpdir sits behind the /var -> /private/var symlink.
 *
 * @param {Record<string, string>} [files]
 * @returns {string}
 */
export function site(files = {}) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nera-structured-data-')))
    created.push(dir)
    for (const [file, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), content)
    }
    return dir
}
