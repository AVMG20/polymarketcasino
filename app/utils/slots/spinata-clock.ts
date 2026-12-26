// Spiñata runs on the slots' shared tween clock, plus a way to ask whether something is still
// being moved by it (a symbol only sways on its thread while nothing else turns it).
import { Clock } from './piggyriot-clock'

export { backOut, bounce, clamp, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'

export class SpinataClock extends Clock {
    private readonly busy = new Map<object, number>()

    override tween(ms: number, step: (k: number) => void, ease?: (t: number) => number, delay = 0, key?: object): Promise<void> {
        const done = super.tween(ms, step, ease, delay, key)
        if (!key) return done
        this.busy.set(key, (this.busy.get(key) ?? 0) + 1)
        return done.then(() => {
            const left = this.busy.get(key)! - 1
            if (left > 0) this.busy.set(key, left)
            else this.busy.delete(key)
        })
    }

    has(key: object) {
        return this.busy.has(key)
    }
}
