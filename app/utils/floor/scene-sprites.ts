import { machineSprites } from './art/machines'
import { spriteKeys } from './art/sprites'
import type { FloorScene } from './types'

/** Every rendered sprite a scene draws: load them before handing the scene to the engine. */
export function sceneSprites(scene: FloorScene): string[] {
    return [
        // Only the city this casino stands in: each is a large picture.
        `cities/${scene.city ?? 'polynux'}`,
        ...spriteKeys('rooms'),
        // All of them: the shop puts one in hand without a scene change.
        ...spriteKeys('decor'),
        ...scene.plots.flatMap(plot => machineSprites(plot.id, Math.max(1, plot.level), plot.golden))
    ]
}

/** What the next build steps will show, to fetch while nothing is waiting for it. */
export function nextSprites(scene: FloorScene): string[] {
    return scene.plots.filter(plot => plot.status === 'building').flatMap(plot => machineSprites(plot.id, plot.level + 1, plot.golden))
}
