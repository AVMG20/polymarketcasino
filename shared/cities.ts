/**
 * The World Tour: once everything in a casino is built, its owner can sell up
 * and reopen in another city (backend/internal/app/legacy.go). Every city plays by its
 * own rules: which games come first, who walks in and what building costs.
 * This file only holds the names, so the floor's art can read it without the
 * economy (shared/legacy.ts has the rules).
 */

export type CityId = 'polynux' | 'neon' | 'dunes' | 'isla' | 'alps' | 'orbit'

/** Tour order: the home town first. */
export const CITY_IDS: readonly CityId[] = ['polynux', 'neon', 'dunes', 'isla', 'alps', 'orbit']

export function isCity(value: unknown): value is CityId {
    return typeof value === 'string' && (CITY_IDS as readonly string[]).includes(value)
}
