import { CITY_IDS } from '#shared/cities'
import { GAMES } from '#shared/games/registry'
import { CASINO_ICON } from '#shared/icon'
import { CASINO_GAME_SLUG, STAR_LEVELS } from '#shared/stars'
import type { HubManifest } from './hub'
import { casinoEnv } from './env'

const CARD_TABLES = GAMES.filter(game => game.live).map(game => game.name)
const SLOTS = GAMES.filter(game => game.kind === 'slot').length

/** The hub's game page (Markdown): what you do here, not a list of every game. */
function describe(): string {
    return [
        'Start with two machines in a back room and turn them into the biggest casino in town.',
        `**Play.** ${GAMES.length} games: ${SLOTS} slots with their own bonuses, roulette, dice and other originals, and live tables where you sit with other players (${CARD_TABLES.join(', ')}).`,
        '**Build.** Your guests bring in coins, and coins win chips. Spend those on new rooms, better machines and decorations, all the way up to the Rooftop.',
        `**Move on.** Sell a finished casino and open the next one in another city. There are ${CITY_IDS.length}, each with its own rules.`,
        'Drop by other players\' casinos too: you can walk around and play there. Ten goals earn the ten stars, from casino level 10 to a World Tour of three cities.'
    ].join('\n\n')
}

/** What the casino declares to the hub: one game, `casino`, with its ten star levels (one per casino goal reached). */
export function casinoManifest(): HubManifest {
    const { publicUrl } = casinoEnv()
    return {
        games: [
            {
                slug: CASINO_GAME_SLUG,
                visibility: 'public',
                name: 'Polynux Casino',
                tagline: 'Build your own casino and play every game in it',
                description: describe(),
                playPath: '/',
                icon: CASINO_ICON,
                cover: `${publicUrl}/images/casino-cover.webp`,
                accent: '#e0a100',
                stars: STAR_LEVELS.map(({ key, name, description }) => ({ key, name, description }))
            }
        ]
    }
}
