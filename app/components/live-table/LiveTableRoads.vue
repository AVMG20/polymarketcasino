<script setup lang="ts">
import { ChartNoAxesColumn } from 'lucide-vue-next'
import { bigRoadColumns, type BacHistoryEntry } from '#shared/tables/baccarat'

/**
 * Baccarat's scoreboard: how the shoe has gone, as the big road (a streak runs down, a change starts a new column, a
 * tie is a green stroke), with the count. Always up on a wide screen; behind a button on a phone.
 */
const props = defineProps<{ history: BacHistoryEntry[] }>()
const open = ref(false)
const count = computed(() => {
    const out = { player: 0, banker: 0, tie: 0 }
    for (const entry of props.history) out[entry.winner]++
    return out
})
const columns = computed(() => bigRoadColumns(props.history).slice(-14))
const last = computed(() => props.history.slice(-12))
</script>

<template>
  <button type="button" class="lt-round lg:hidden" :class="{ on: open }" aria-label="The shoe so far" :aria-expanded="open" @click="open = !open"><ChartNoAxesColumn class="size-5" :stroke-width="3" /></button>
  <section class="lt-roads" :class="open ? '' : 'max-lg:hidden'" aria-label="The shoe so far">
    <header>
      <span class="player">Player <b>{{ count.player }}</b></span>
      <span class="banker">Banker <b>{{ count.banker }}</b></span>
      <span class="tie">Tie <b>{{ count.tie }}</b></span>
    </header>
    <p v-if="!history.length">The road fills as the shoe plays.</p>
    <div v-else class="road">
      <div v-for="(column, c) in columns" :key="c">
        <i v-for="row in Math.min(6, column.rows)" :key="row" :class="[column.result, { ties: column.ties && row === Math.min(6, column.rows) }]" />
      </div>
    </div>
    <div v-if="history.length" class="beads"><i v-for="(entry, i) in last" :key="i" :class="entry.winner">{{ entry.winner[0]!.toUpperCase() }}</i></div>
  </section>
</template>
