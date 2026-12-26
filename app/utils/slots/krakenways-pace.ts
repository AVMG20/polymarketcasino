// One clock for a round's animation: every tween and wait of the reveal goes
// through it, so turbo, slam-stop and skip speed up what is already moving
// instead of cutting it off.
import gsap from 'gsap'

type Vars = gsap.TweenVars

export class KwPace {
    speed = 1
    private live = new Set<gsap.core.Animation>()
    private dead = false

    private track<T extends gsap.core.Animation>(tween: T): T {
        this.live.add(tween)
        tween.timeScale(this.speed)
        return tween
    }

    to(target: gsap.TweenTarget, vars: Vars): gsap.core.Tween {
        const done = vars.onComplete
        const tween: gsap.core.Tween = gsap.to(target, {
            ...vars,
            onComplete: () => {
                this.live.delete(tween)
                done?.()
            }
        })
        return this.track(tween)
    }

    from(target: gsap.TweenTarget, from: Vars, vars: Vars): gsap.core.Tween {
        gsap.set(target, from)
        return this.to(target, vars)
    }

    /** Resolves once the tween is over, or was replaced by another one on the same target. */
    run(target: gsap.TweenTarget, vars: Vars): Promise<void> {
        return new Promise((resolve) => {
            this.to(target, { ...vars, onComplete: () => resolve(), onInterrupt: () => resolve() })
        })
    }

    wait(seconds: number): Promise<void> {
        if (seconds <= 0) return Promise.resolve()
        return this.run({ v: 0 }, { v: 1, duration: seconds, ease: 'none' })
    }

    /** Run `fn` after a delay, on this clock. */
    after(seconds: number, fn: () => void) {
        void this.wait(seconds).then(() => {
            if (!this.dead) fn()
        })
    }

    setSpeed(speed: number) {
        this.speed = speed
        for (const tween of this.live) tween.timeScale(speed)
    }

    /** The stage is gone: stop everything. Promises still waiting stay unresolved, so a round's script just ends there. */
    kill() {
        this.dead = true
        for (const tween of this.live) {
            tween.eventCallback('onInterrupt', null)
            tween.kill()
        }
        this.live.clear()
    }
}
