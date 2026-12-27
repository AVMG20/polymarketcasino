<script setup lang="ts" generic="TSeat">
import type { SeatView } from '#shared/tables/protocol'
import type { TableScene } from '~/composables/useTableScene'

/**
 * The chairs round the table: an invitation where nobody sits, a plate for everyone but you (your side of the table
 * is the dock). `sitY` is where a chair's mark lies in its seat's own frame.
 */
const props = defineProps<{
    scene: TableScene
    at: (x: number, y: number, z?: number) => { left: string, top: string }
    seats: (SeatView<TSeat> | null)[]
    sitY: number
    bubbles: Record<number, string>
    turn: (seat: SeatView<TSeat>, index: number) => boolean
    stake: (seat: SeatView<TSeat>) => number
    /** What the round did to a seat, once the table has shown it. */
    net: (seat: SeatView<TSeat>) => number | null
    connected: boolean
    betting: boolean
    /** Your own result is up: the others step back on a phone. */
    quiet?: boolean
}>()
const { scene } = props
const spot = (index: number, y: number) => {
    const p = scene.place(index, 0, y)
    return props.at(p.x, p.y)
}
const small = computed(() => scene.view.value === 'tall')
</script>

<template>
  <template v-for="(seat, i) in seats" :key="i">
    <LiveTableSit
      v-if="!seat"
      class="lt-onfelt"
      :style="spot(i, small && !scene.isHero(i) ? 0 : sitY)"
      :big="scene.isHero(i)"
      :mode="scene.mine.value !== null || !connected ? 'taken' : scene.canSit.value ? 'open' : 'locked'"
      @sit="scene.sit(i)"
    />
    <LiveTablePlate
      v-else-if="!scene.isHero(i) || scene.mine.value === null"
      class="lt-onfelt"
      :class="{ 'lt-quiet': quiet, 'far': scene.place(i, 0, 0).x > 0 }"
      :style="spot(i, -2.3)"
      :seat="seat"
      :small="small"
      :standing="scene.standings.value[seat.playerId]"
      :stake="scene.outcomeShown.value ? 0 : stake(seat)"
      :turn="turn(seat, i)"
      :ready="betting && seat.votedStart"
      :bubble="bubbles[i]"
      :result="scene.outcomeShown.value ? net(seat) : null"
    />
  </template>
</template>
