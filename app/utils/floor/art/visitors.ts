import type { VisitorTierId } from '#shared/visitors'
import { darken, lighten } from '../iso'
import type { Accessory, Hat, Look, Outfit } from './characters'
import { HAIRS, SKINS } from './palette'

/**
 * How each visitor tier dresses: four outfits per tier, worn by two faces
 * each (8 looks a tier, 32 in all). Some wear the tier's colour, the others
 * their own (`alt`, `altHat`), so a hall of Tourists isn't one blue crowd;
 * the disc under everyone's feet keeps the tier's colour. Clothes say the
 * rest: Tourists casual, Regulars smart-casual, High Rollers in suits with
 * jewellery, Whales in gold, ermine and ice.
 */
interface TierOutfit {
    outfit: Outfit
    /** The shirt: the tier colour, a shade of it, or a fixed colour. */
    shirt: (color: string) => string
    /** What the second face wears instead. */
    alt?: string
    pants: string
    hat: Hat
    hatColor: (color: string) => string
    /** The second face's hat, when it wears another. */
    altHat?: string
    accessory: Accessory
}

const same = (c: string) => c
const OUTFITS: Record<VisitorTierId, readonly TierOutfit[]> = {
    tourist: [
        { outfit: 'hawaiian', shirt: same, alt: '#ff8f6b', pants: '#c9a46a', hat: 'cap', hatColor: c => darken(c, 0.25), altHat: '#f6ecd6', accessory: 'none' },
        { outfit: 'stripes', shirt: same, alt: '#f2b84b', pants: '#4a6fa5', hat: 'none', hatColor: same, accessory: 'shades' },
        { outfit: 'classic', shirt: () => '#6fae7c', alt: '#f4ecdc', pants: '#5a3f2e', hat: 'beanie', hatColor: c => darken(c, 0.3), altHat: '#d9534a', accessory: 'headphones' },
        { outfit: 'hawaiian', shirt: () => '#8f7fd6', alt: '#e8709c', pants: '#7a5a86', hat: 'none', hatColor: same, accessory: 'none' }
    ],
    regular: [
        { outfit: 'classic', shirt: same, alt: '#efe6d4', pants: '#3b3552', hat: 'none', hatColor: same, accessory: 'none' },
        { outfit: 'hoodie', shirt: same, alt: '#5f7197', pants: '#2f4a6b', hat: 'none', hatColor: same, accessory: 'none' },
        { outfit: 'classic', shirt: c => darken(c, 0.1), alt: '#9a6644', pants: '#44445a', hat: 'fedora', hatColor: () => '#3b3552', accessory: 'bowtie' },
        { outfit: 'stripes', shirt: c => lighten(c, 0.18), alt: '#d0655a', pants: '#5a4632', hat: 'none', hatColor: same, accessory: 'none' }
    ],
    highroller: [
        { outfit: 'velvet', shirt: same, pants: '#1a1424', hat: 'none', hatColor: same, accessory: 'goldchain' },
        { outfit: 'tuxedo', shirt: c => darken(c, 0.35), pants: '#1a1424', hat: 'fedora', hatColor: () => '#1a1424', accessory: 'none' },
        { outfit: 'velvet', shirt: c => darken(c, 0.15), pants: '#2b2236', hat: 'none', hatColor: same, accessory: 'monocle' },
        { outfit: 'tuxedo', shirt: c => darken(c, 0.12), pants: '#231a34', hat: 'none', hatColor: same, accessory: 'shades' }
    ],
    whale: [
        { outfit: 'goldsuit', shirt: same, pants: '#1a1424', hat: 'tophat', hatColor: () => '#1a1424', accessory: 'goldchain' },
        { outfit: 'robe', shirt: () => '#a3182f', pants: '#2b2236', hat: 'crown', hatColor: same, accessory: 'icechain' },
        { outfit: 'diamond', shirt: () => '#9fdcf5', pants: '#1f2a44', hat: 'tophat', hatColor: same, accessory: 'shades' },
        { outfit: 'goldsuit', shirt: c => lighten(c, 0.2), pants: '#4a2a14', hat: 'cowboy', hatColor: () => '#f6e7c8', accessory: 'icechain' }
    ]
}

/** Faces per outfit: skin and hair pairs that read well under every hat. */
const FACES: readonly { skin: number, hair: number, style: Look['style'] }[] = [
    { skin: 0, hair: 1, style: 'short' },
    { skin: 3, hair: 0, style: 'long' },
    { skin: 1, hair: 3, style: 'bun' },
    { skin: 4, hair: 4, style: 'spiky' },
    { skin: 5, hair: 2, style: 'ponytail' },
    { skin: 2, hair: 6, style: 'short' },
    { skin: 4, hair: 0, style: 'afro' },
    { skin: 0, hair: 7, style: 'long' },
    { skin: 1, hair: 6, style: 'mohawk' },
    { skin: 3, hair: 4, style: 'bun' },
    { skin: 2, hair: 5, style: 'bald' }
]

export const LOOKS_PER_TIER = OUTFITS.tourist.length * 2

const cache = new Map<string, Look[]>()

/** The looks a tier's guests wear (LOOKS_PER_TIER of them), dressed in its colour. */
export function tierLooks(tier: VisitorTierId, color: string): Look[] {
    const key = `${tier}:${color}`
    let looks = cache.get(key)
    if (looks) return looks
    const tierIndex = (['tourist', 'regular', 'highroller', 'whale'] as const).indexOf(tier)
    looks = OUTFITS[tier].flatMap((o, i) => [0, 1].map((k) => {
        const face = FACES[(i * 2 + k + tierIndex * 3) % FACES.length]!
        return {
            skin: SKINS[face.skin]!,
            hair: HAIRS[face.hair]!,
            // Under a hat a ponytail or a mohawk reads as a beard from behind: those wear plain hair there.
            style: o.hat !== 'none' && face.style === 'ponytail' ? 'long' : o.hat !== 'none' && face.style === 'mohawk' ? 'short' : face.style,
            shirt: (k && o.alt) || o.shirt(color),
            pants: o.pants,
            hat: o.hat,
            hatColor: (k && o.altHat) || o.hatColor(color),
            outfit: o.outfit,
            accessory: o.accessory,
            npc: true
        }
    }))
    cache.set(key, looks)
    return looks
}
