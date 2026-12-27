// `bun run dev`: the Go backend on :3200 with the Nuxt dev server (hot reload)
// behind it on :3201. A change under backend/ rebuilds and restarts the backend;
// a build that fails leaves the old one running.
import { watch } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Subprocess } from 'bun'

const PORT = process.env.PORT || '3200'
const NUXT_PORT = String(Number(PORT) + 1)
const root = resolve(import.meta.dirname, '..')
const binary = resolve(root, '.data/casino-dev')
const inherit = { cwd: root, stdout: 'inherit', stderr: 'inherit' } as const

let backend: Subprocess | null = null

async function restart() {
    const build = Bun.spawn(['go', 'build', '-o', binary, './cmd/casino'], { ...inherit, cwd: resolve(root, 'backend') })
    if (await build.exited) return
    backend?.kill()
    await backend?.exited
    backend = Bun.spawn([binary], { ...inherit, env: { ...process.env, HOST: process.env.HOST ?? '', PORT, PNX_DEV_PROXY: `http://127.0.0.1:${NUXT_PORT}` } })
}

await mkdir(resolve(root, '.data'), { recursive: true })
await restart()
const nuxt = Bun.spawn(['bun', '--bun', 'nuxt', 'dev', '--port', NUXT_PORT, '--host', '127.0.0.1'], inherit)

let timer: ReturnType<typeof setTimeout> | undefined
let queue = Promise.resolve()
watch(resolve(root, 'backend'), { recursive: true }, (_, file) => {
    if (!file || !/\.(go|sql|json)$/.test(file) || /testdata|_test\.go$/.test(file)) return
    clearTimeout(timer)
    timer = setTimeout(() => {
        queue = queue.then(restart)
    }, 200)
})

async function stop() {
    backend?.kill()
    nuxt.kill()
    await Promise.all([backend?.exited, nuxt.exited])
    process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
await nuxt.exited
await stop()
