/**
 * How fast a slot's clock runs with turbo on. The reels hurry; what a player waits for (a bonus, a big win) only gets a
 * little quicker, or it is over before it was seen.
 */
export const TURBO_SPIN = 1.9
export const TURBO_MOMENT = 1.35

/** `apply` puts the rate on the clock; it also runs when a moment starts and ends, which undoes a hurried part. */
export function turboPace(turbo: () => boolean, apply: () => void) {
    let moments = 0
    return {
        rate: (spin = TURBO_SPIN) => (!turbo() ? 1 : moments ? TURBO_MOMENT : spin),
        /** Runs a part worth watching at its own pace. */
        async moment<T>(work: () => Promise<T>): Promise<T> {
            moments++
            apply()
            try {
                return await work()
            } finally {
                moments--
                apply()
            }
        }
    }
}
