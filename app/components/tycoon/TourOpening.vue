<script setup lang="ts">
import { Crown } from 'lucide-vue-next'
import { findCity, type CityId } from '#shared/legacy'
import posters from '~/utils/floor/art/sprites/posters.json'

/**
 * The move: the new city slides in under its lights, the plane passes, the
 * grand opening lights up. It covers the floor while that rebuilds; a tap
 * (or six seconds) opens the doors.
 */
const props = defineProps<{ move: { city: CityId, crowns: number } | null }>()
const emit = defineEmits<{ done: [] }>()
const city = computed(() => (props.move ? findCity(props.move.city)! : null))
let timer: ReturnType<typeof setTimeout> | null = null
watch(() => props.move, (move) => {
    if (timer) clearTimeout(timer)
    timer = move ? setTimeout(() => emit('done'), 6_500) : null
})
onBeforeUnmount(() => timer && clearTimeout(timer))

const COLORS = ['#ffc93a', '#a879ff', '#3fd25a', '#4aa6ff', '#ff5470', '#2fe0d0', '#ffffff']
const CONFETTI = Array.from({ length: 70 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: 1.5 + ((i * 53) % 100) / 60,
    time: 2.4 + ((i * 29) % 100) / 60,
    turn: ((i * 71) % 720) - 360,
    color: COLORS[i % COLORS.length]
}))
</script>

<template>
  <Transition name="curtain">
    <div v-if="move && city" class="g-ui opening absolute inset-0 z-[60] grid place-items-center overflow-hidden" :style="{ '--city': city.color }" role="dialog" :aria-label="`Grand opening in ${city.name}`" @click="emit('done')">
      <span class="beam absolute bottom-[-20%] left-1/2 h-[140%] w-[22vmin]" style="--a: -24deg" />
      <span class="beam absolute bottom-[-20%] left-1/2 h-[140%] w-[22vmin]" style="--a: 20deg; --d: -1.6s" />
      <span v-for="(c, i) in CONFETTI" :key="i" class="confetti absolute -top-4 h-3.5 w-2 rounded-sm" :style="{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.time}s`, '--turn': `${c.turn}deg` }" />
      <div class="relative flex flex-col items-center px-4 text-center">
        <img :src="`/floor/posters/${city.id}.webp?v=${posters[city.id].v}`" alt="" class="city w-[min(76vw,54dvh)]" draggable="false">
        <p class="line g-title -mt-6 text-xl text-white/85 uppercase sm:text-2xl" style="--w: 1.1s">Grand opening</p>
        <h2 class="line g-title mt-1 text-[clamp(2.4rem,9vw,5rem)] leading-none" style="--w: 1.25s">{{ city.name }}</h2>
        <p v-if="move.crowns" class="line g-num mt-4 flex items-center gap-2 text-2xl text-[#ffc93a]" style="--w: 1.7s">+{{ move.crowns }}<Crown class="size-7 fill-current" :stroke-width="2.5" /></p>
      </div>
      <svg class="plane absolute top-[16%] left-0 w-[min(34vw,15rem)]" viewBox="0 0 240 80" aria-hidden="true">
        <path d="M14 46C40 30 150 26 200 34c18 3 28 9 28 14s-12 10-32 12C140 66 40 62 14 46Z" fill="#fff7ea" stroke="#1b1329" stroke-width="5" stroke-linejoin="round" />
        <path d="M96 50 60 78h22l58-26ZM30 40 14 12h18l28 26Z" fill="var(--city)" stroke="#1b1329" stroke-width="5" stroke-linejoin="round" />
        <path d="M192 37c10 1 18 4 23 8h-25Z" fill="#7dd3fc" stroke="#1b1329" stroke-width="4" stroke-linejoin="round" />
        <g fill="#1b1329"><circle cx="80" cy="42" r="4" /><circle cx="100" cy="41" r="4" /><circle cx="120" cy="40" r="4" /><circle cx="140" cy="40" r="4" /><circle cx="160" cy="40" r="4" /></g>
      </svg>
    </div>
  </Transition>
</template>

<style scoped>
.opening { background: radial-gradient(75% 65% at 50% 62%, color-mix(in oklab, var(--city) 60%, #1a1038), #1a1038 60%, #0d0820); cursor: pointer; }
.city { filter: drop-shadow(0 30px 26px rgb(0 0 0 / 0.45)); animation: city 1.1s cubic-bezier(0.2, 1.3, 0.35, 1) 0.35s both; }
@keyframes city { from { opacity: 0; transform: translateY(45%) scale(0.55); } }
.line { animation: line 0.55s cubic-bezier(0.2, 1.5, 0.4, 1) var(--w) both; text-shadow: 0 4px 0 rgb(0 0 0 / 0.45); }
@keyframes line { from { opacity: 0; transform: translateY(18px) scale(0.8); } }
.beam {
  background: linear-gradient(0deg, color-mix(in oklab, var(--city) 70%, #fff), transparent 82%);
  opacity: 0.22;
  transform-origin: 50% 100%;
  clip-path: polygon(42% 100%, 58% 100%, 100% 0, 0 0);
  animation: beam 5s ease-in-out infinite alternate;
  animation-delay: var(--d, 0s);
}
@keyframes beam { from { transform: translateX(-50%) rotate(var(--a)); } to { transform: translateX(-50%) rotate(calc(var(--a) * -0.6)); } }
.plane { animation: plane 2.6s cubic-bezier(0.35, 0.1, 0.5, 1) both; }
@keyframes plane { from { transform: translate(-110%, 60%) rotate(-9deg); } to { transform: translate(110vw, -60%) rotate(-14deg); } }
.confetti { animation: fall linear both; }
@keyframes fall { 0% { transform: translateY(0) rotate(0); opacity: 1; } 90% { opacity: 1; } 100% { transform: translateY(108vh) rotate(var(--turn)); opacity: 0; } }
.curtain-enter-active { transition: opacity 0.25s ease; }
.curtain-leave-active { transition: clip-path 0.7s cubic-bezier(0.7, 0, 0.3, 1); clip-path: circle(120% at 50% 55%); }
.curtain-enter-from { opacity: 0; }
.curtain-leave-to { clip-path: circle(0% at 50% 55%); }
@media (prefers-reduced-motion: reduce) {
  .city, .line, .beam, .confetti, .plane { animation: none; }
  .confetti, .plane { display: none; }
  .curtain-leave-active { transition: opacity 0.2s ease; clip-path: none; }
  .curtain-leave-to { opacity: 0; clip-path: none; }
}
</style>
