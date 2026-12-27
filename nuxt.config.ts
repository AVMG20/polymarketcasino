import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
    modules: [
        'shadcn-nuxt',
        '@nuxtjs/color-mode',
        '@vueuse/nuxt'
    ],

    // A client-rendered SPA: games are canvas/DOM toys behind a session, so
    // there is nothing to server-render and no hydration to keep in sync.
    ssr: false,

    devtools: { enabled: false },

    // shadcn-nuxt registers app/components/ui itself; everything else
    // auto-registers with its folder as prefix (casino/Lobby.vue → CasinoLobby).
    components: [
        { path: '~/components', extensions: ['vue'], ignore: ['ui/**'] }
    ],

    css: ['~/assets/css/main.css'],

    // Dev-only pages (the floor sandbox) never ship in a production build.
    ignore: process.env.NODE_ENV === 'production' ? ['**/pages/dev/**'] : [],

    shadcn: {
        prefix: '',
        componentDir: './app/components/ui'
    },

    colorMode: {
        preference: 'dark',
        fallback: 'dark',
        classSuffix: ''
    },

    sourcemap: { server: false, client: false },

    compatibilityDate: '2025-01-15',

    // Only the client: the backend is the Go server in backend/, which serves this
    // build and hands pages to `nuxt dev` in development (scripts/dev.ts).
    nitro: {
        logLevel: 2,
        // .br and .gz next to every script and stylesheet: the Go server picks one.
        compressPublicAssets: { brotli: true, gzip: true },
        // Tests and scripts run on Bun; they typecheck with the server project.
        typescript: {
            tsConfig: {
                include: ['../test/**/*', '../scripts/**/*'],
                compilerOptions: { types: ['bun'] }
            }
        }
    },

    vite: {
        plugins: [tailwindcss()],
        build: {
            reportCompressedSize: false
        }
    }
})
