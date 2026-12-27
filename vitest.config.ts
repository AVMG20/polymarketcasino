import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// The rules in shared/. The server's own tests are in Go (backend/).
export default defineConfig({
    test: {
        include: ['test/**/*.spec.ts']
    },
    resolve: {
        alias: {
            '#shared': resolve(import.meta.dirname, 'shared')
        }
    }
})
