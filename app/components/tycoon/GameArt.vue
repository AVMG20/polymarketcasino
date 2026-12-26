<script setup lang="ts">
import { findTycoonGame } from '#shared/tycoon'
import { spriteUrl } from '~/utils/floor/art/sprites'

/**
 * A game as a little picture: its own machine from the casino floor, moving
 * parts in place, under a spotlight in the game's accent colour.
 */
const props = defineProps<{ slug: string }>()
const accent = computed(() => findTycoonGame(props.slug)?.accent ?? '#a879ff')
const src = computed(() => spriteUrl(`machines/${props.slug}-icon`))
</script>

<template>
  <span
    class="relative grid size-full place-items-center overflow-hidden"
    :style="{ background: `radial-gradient(circle at 50% 32%, color-mix(in oklab, ${accent} 62%, #3b2c58), #2a1f3f 68%, #140e1f)` }"
    aria-hidden="true"
  >
    <span class="absolute inset-x-[12%] bottom-[7%] h-[18%] rounded-[50%] bg-black/35 blur-[3px]" />
    <img v-if="src" :src="src" alt="" class="absolute inset-0 size-full object-contain p-[5%]" decoding="async" draggable="false">
  </span>
</template>
