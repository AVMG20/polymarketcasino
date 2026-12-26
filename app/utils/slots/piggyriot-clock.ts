// Piggy Riot's own clock: every move on the stage runs on the Pixi ticker through it, so
// skipping, turbo and leaving the page speed up or drop everything at once.

export type Ease = (t: number) => number

export const linear: Ease = t => t
export const easeIn: Ease = t => t * t * t
export const easeOut: Ease = t => 1 - (1 - t) ** 3
export const easeInOut: Ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
export const backOut = (s = 1.7): Ease => t => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2
export const backIn = (s = 1.7): Ease => t => (s + 1) * t ** 3 - s * t * t
export const elastic = (wobbles = 3, damp = 6): Ease => t => (t >= 1 ? 1 : 1 - Math.exp(-damp * t) * Math.cos(wobbles * Math.PI * 2 * t) * (1 - t * 0.2))
export const bounce: Ease = (t) => {
    const n = 7.5625
    if (t < 1 / 2.75) return n * t * t
    if (t < 2 / 2.75) return n * (t -= 1.5 / 2.75) * t + 0.75
    if (t < 2.5 / 2.75) return n * (t -= 2.25 / 2.75) * t + 0.9375
    return n * (t -= 2.625 / 2.75) * t + 0.984375
}

interface Job {
    at: number
    dur: number
    ease: Ease
    step: (k: number) => void
    done: () => void
    key?: object
}

export class Clock {
    /** 1 is normal speed; turbo and skipping raise it. */
    rate = 1
    private jobs: Job[] = []
    private dead = false

    /** Run `step` from 0 to 1 over `ms`. `key` replaces a running tween with the same key. Resolves when done or replaced. */
    tween(ms: number, step: (k: number) => void, ease: Ease = easeOut, delay = 0, key?: object): Promise<void> {
        if (key) this.cancel(key)
        return new Promise((resolve) => {
            if (this.dead) return
            this.jobs.push({ at: -delay, dur: Math.max(1, ms), ease, step, done: resolve, key })
        })
    }

    wait(ms: number): Promise<void> {
        return this.tween(ms, () => {}, linear)
    }

    /** Drop the tween with this key where it is; whoever waits for it goes on. */
    cancel(key: object) {
        for (const job of this.jobs.filter(j => j.key === key)) {
            this.jobs.splice(this.jobs.indexOf(job), 1)
            job.done()
        }
    }

    tick(ms: number) {
        const dt = Math.min(ms, 60) * this.rate
        for (const job of this.jobs.slice()) {
            // A step before this one may have cancelled it.
            if (!this.jobs.includes(job)) continue
            job.at += dt
            if (job.at < 0) continue
            const t = Math.min(1, job.at / job.dur)
            job.step(job.ease(t))
            if (t >= 1) {
                const i = this.jobs.indexOf(job)
                if (i >= 0) this.jobs.splice(i, 1)
                job.done()
            }
        }
    }

    destroy() {
        this.dead = true
        this.jobs = []
    }
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
