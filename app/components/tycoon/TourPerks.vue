<script setup lang="ts">
import type { Component } from 'vue'
import { BadgePercent, BookUser, Check, Crown, DraftingCompass, HardHat, Luggage, Megaphone, PhoneCall, Users, Vault } from 'lucide-vue-next'
import { perkBlocker, perkRank, PERKS, type PerkDef, type PerkId } from '#shared/legacy'

/** The World Tour's perks: bought with crowns, for good, in every city. */
const tycoon = useTycoon()
const sound = useTycoonSound()
const legacy = computed(() => tycoon.legacy.value)

const LOOK: Record<PerkId, { icon: Component, color: string }> = {
    fame: { icon: Megaphone, color: '#4aa6ff' },
    blackbook: { icon: BookUser, color: '#a879ff' },
    foreman: { icon: HardHat, color: '#ff9a2e' },
    haggler: { icon: BadgePercent, color: '#3fd25a' },
    vault: { icon: Vault, color: '#ffc93a' },
    suitcase: { icon: Luggage, color: '#ff7ab0' },
    regulars: { icon: Users, color: '#34d399' },
    crew: { icon: PhoneCall, color: '#ff5470' },
    blueprints: { icon: DraftingCompass, color: '#2fe0d0' }
}

const cards = computed(() => PERKS.map((def) => {
    const rank = perkRank(legacy.value, def.id)
    return { def, rank, cost: def.cost[rank] ?? null, now: def.ranks[rank - 1] ?? null, next: def.ranks[rank] ?? null, blocked: perkBlocker(legacy.value, def.id) }
}))

const bought = ref<PerkId | null>(null)
async function buy(def: PerkDef) {
    if (perkBlocker(legacy.value, def.id)) return
    if (!await tycoon.buyPerk(def.id)) return
    sound.play('kaching')
    bought.value = null
    void nextTick(() => (bought.value = def.id))
}
</script>

<template>
  <div>
    <p class="mb-3 max-w-xl text-[15px] leading-5 font-semibold text-[var(--g-muted)]">A perk is yours for good and works in every city. Selling a finished casino earns the crowns.</p>
    <ul class="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 lg:grid-cols-3">
      <li v-for="c in cards" :key="c.def.id" class="perk flex min-w-0 flex-col gap-3 rounded-[22px] p-3.5" :class="bought === c.def.id ? 'g-pop' : ''">
        <div class="flex items-center gap-3">
          <span class="grid size-13 shrink-0 place-items-center rounded-2xl shadow-[0_3px_0_rgb(0_0_0/0.4),inset_0_2px_0_rgb(255_255_255/0.35)]" :style="{ background: LOOK[c.def.id].color }"><component :is="LOOK[c.def.id].icon" class="size-7 text-white drop-shadow-[0_2px_0_rgb(0_0_0/0.3)]" :stroke-width="2.5" /></span>
          <div class="min-w-0">
            <h3 class="g-title truncate text-xl leading-6">{{ c.def.name }}</h3>
            <span class="mt-1 flex gap-1" :aria-label="`Rank ${c.rank} of ${c.def.cost.length}`"><span v-for="n in c.def.cost.length" :key="n" class="h-2 w-6 rounded-full border border-black/40" :class="n <= c.rank ? 'bg-[#ffc93a]' : 'bg-black/40'" /></span>
          </div>
        </div>
        <div class="min-h-10 flex-1 text-[15px] leading-5 font-semibold">
          <p v-if="c.now" class="text-[#7ee08f]">{{ c.now }}</p>
          <p v-if="c.next" :class="c.now ? 'text-[var(--g-muted)]' : ''">{{ c.now ? `Next: ${c.next.charAt(0).toLowerCase()}${c.next.slice(1)}` : c.next }}</p>
        </div>
        <span v-if="c.cost === null" class="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-black/30 font-semibold text-[#7ee08f]"><Check class="size-4.5" :stroke-width="3.5" />Best rank</span>
        <button v-else type="button" class="g-btn h-11 rounded-xl text-lg" :class="c.blocked ? 'g-off' : 'g-gold'" :aria-disabled="!!c.blocked" :disabled="tycoon.busy.value" :title="c.blocked ?? `Get ${c.def.name}`" @click="buy(c.def)">
          <Crown class="size-5 fill-current" :stroke-width="2.5" />{{ c.cost }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.perk {
  background: linear-gradient(180deg, #45356a, #33264f 70%);
  border: 2px solid #120c1d;
  box-shadow: 0 4px 0 #120c1d, inset 0 2px 0 rgb(255 255 255 / 0.12);
}
</style>
