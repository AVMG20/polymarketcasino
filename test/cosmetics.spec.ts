import { describe, expect, it } from 'vitest'
const C = await import('../shared/cosmetics')

describe('catalog', () => {
    it('keeps prices cosmetic: avatar items in gems (5-50, premium up to ~100), basic skins in chips, premium skins in gems', () => {
        for (const def of C.COSMETICS) {
            expect(def.key).toBe(`${def.slot}:${def.id}`)
            expect(def.gems > 0 && def.chips > 0).toBe(false)
            if (def.gems) expect(def.gems).toBeGreaterThanOrEqual(5)
            if (def.gems) expect(def.gems).toBeLessThanOrEqual(def.premium ? 200 : 50)
            // The look (hair, hair colour, skin tone) is always free.
            if ((C.LOOK_SLOTS as readonly string[]).includes(def.slot)) expect(C.isFree(def)).toBe(true)
        }
        expect(new Set(C.COSMETICS.map(c => c.key)).size).toBe(C.COSMETICS.length)
        // The defaults are free, and every slot has a few free items.
        for (const slot of C.AVATAR_SLOTS) {
            expect(C.isFree(C.findCosmetic(`${slot}:${C.DEFAULT_AVATAR[slot]}`)!)).toBe(true)
            expect(C.cosmeticsIn(slot).filter(C.isFree).length).toBeGreaterThanOrEqual(2)
        }
        for (const slot of C.LOOK_SLOTS) {
            expect(C.DEFAULT_AVATAR[slot]).toBe(C.AUTO)
            expect(C.cosmeticsIn(slot).length).toBeGreaterThanOrEqual(6)
        }
        expect(C.isFree(C.findCosmetic('skin:classic')!)).toBe(true)
        const skins = C.cosmeticsIn('skin').filter(s => !C.isFree(s))
        expect(skins.filter(s => s.chips > 0).length).toBeGreaterThanOrEqual(2)
        expect(skins.filter(s => s.gems > 0).length).toBeGreaterThanOrEqual(1)
    })

    it('normalizes stored looks and skins', () => {
        expect(C.normalizeAvatar(null)).toEqual(C.DEFAULT_AVATAR)
        expect(C.normalizeAvatar({ hat: 'crown', outfit: 'nope', accessory: 3 })).toEqual({ ...C.DEFAULT_AVATAR, hat: 'crown' })
        expect(C.normalizeAvatar({ hair: 'afro', haircolor: 'pink', skintone: 'green' })).toEqual({ ...C.DEFAULT_AVATAR, hair: 'afro', haircolor: 'pink' })
        expect(C.normalizeSkins({ main: 'royal', pit: 'classic', lounge: 'moon', highlimit: 7 })).toEqual({ main: 'royal' })
        expect(C.normalizeSkins({ backroom: 'emerald', main: 'ivory' })).toEqual({ backroom: 'emerald', main: 'ivory' })
    })

    it('gives every room its own colours as a free skin for the other rooms', () => {
        const basics = Object.entries(C.BASIC_SKINS)
        expect(new Set(basics.map(([, zone]) => zone)).size).toBe(6)
        for (const [skin] of basics) expect(C.isFree(C.findCosmetic(`skin:${skin}`)!)).toBe(true)
    })
})
