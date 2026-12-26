<script setup lang="ts">
import type { IlloName } from '~/utils/tycoon-art'
import versions from '~/utils/floor/art/sprites/illo.json'

/**
 * The pictures of everything that isn't a game: the zones, the upgrades,
 * the gem shop's items and the missions. Rendered like the floor's own art
 * (art/blender/rooms_illo.py, public/floor/illo/) over a spotlight in the
 * item's colour. `plain` leaves out the backdrop (for a picture on a
 * coloured badge). The backdrop bleeds past the square, so the picture can
 * sit in a wider box.
 */
const props = defineProps<{ name: IlloName, color?: string, plain?: boolean }>()
const accent = computed(() => props.color ?? '#a879ff')
const uid = useId()
const src = computed(() => `/floor/illo/${props.name}.webp?v=${(versions as Record<string, { v: string }>)[props.name]?.v ?? 0}`)
</script>

<template>
  <svg viewBox="0 0 100 100" class="block size-full" aria-hidden="true">
    <template v-if="!plain">
      <defs>
        <radialGradient :id="`${uid}-bg`" gradientUnits="userSpaceOnUse" cx="50" cy="32" r="80">
          <stop offset="0" :style="{ stopColor: `color-mix(in oklab, ${accent} 60%, #3b2c58)` }" />
          <stop offset="0.7" stop-color="#241a36" />
          <stop offset="1" stop-color="#140e1f" />
        </radialGradient>
        <radialGradient :id="`${uid}-floor`">
          <stop offset="0" stop-color="#0c0716" stop-opacity="0.6" />
          <stop offset="1" stop-color="#0c0716" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect x="-100" y="-100" width="300" height="300" :fill="`url(#${uid}-bg)`" />
      <ellipse cx="50" cy="84" rx="44" ry="12" :fill="`url(#${uid}-floor)`" />
    </template>
    <image
      :href="src"
      :x="plain ? 1 : 7"
      :y="plain ? 1 : 6"
      :width="plain ? 98 : 86"
      :height="plain ? 98 : 86"
    />
  </svg>
</template>
