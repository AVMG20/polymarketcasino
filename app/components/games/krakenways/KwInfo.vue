<script setup lang="ts">
import { XIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import {
    KW_BUY_COSTS, KW_DEEP_SPINS, KW_GRAB_TUMBLES, KW_MARKS, KW_MAX_WAYS, KW_MAX_WIN, KW_MIDNIGHT_SPINS, KW_PAY_SYMBOLS, KW_PAYS, KW_SCATTERS_FOR_DEEP, KW_SYMBOLS
} from '#shared/slots/krakenways'
import { slotThemeVars } from '~/utils/slots/slot-controls'
import { KRAKEN_BAR_THEME } from '~/utils/slots/slot-themes'
import { kwArt } from '~/utils/slots/krakenways-assets'

/** The captain's log: what pays, what the Kraken does and how the dive works, all from the live rules. */
const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['pays', 'Pays'], ['kraken', 'The Kraken'], ['deep', 'The Deep'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES = ['10', 'Jack', 'Queen', 'King', 'Ace', 'Pearl', 'Doubloon', 'Compass', 'Anglerfish', 'Diver’s helmet']
const rows = Array.from({ length: KW_PAY_SYMBOLS }, (_, i) => KW_PAY_SYMBOLS - 1 - i).map(symbol => ({
    symbol, name: NAMES[symbol]!, art: KW_SYMBOLS[symbol]!,
    pays: KW_PAYS[symbol]!.map((pay, i) => ({ count: i + 2, pay })).filter(p => p.pay > 0).reverse()
}))
const rtp = `${formatNumber((findGame('krakenways')?.rtp ?? 0) * 100, false)}%`
const PERKS = {
    twilight: 'The Kraken is awake: at least one of its moves strikes on every spin.',
    midnight: 'It wrenches a reel open. That reel stays at full height for the rest of the dive.',
    abyss: 'A second reel is held open at full height.',
    trench: `Face to face. When your spins run out you get one more: every reel torn open for all ${formatNumber(KW_MAX_WAYS, false)} ways, with Ink and Grab on top.`
} as const

const panel = ref<HTMLElement>()
watch(open, async (is) => {
    if (!is) return
    await nextTick()
    panel.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="kwi">
      <div v-if="open" class="kwi" :style="slotThemeVars(KRAKEN_BAR_THEME)" @click.self="open = false" @keydown.esc="open = false">
        <section ref="panel" class="kwi-panel" role="dialog" aria-modal="true" aria-label="Paytable and rules" tabindex="-1">
          <header class="kwi-head">
            <img :src="kwArt('logo')" alt="Kraken Ways" class="kwi-logo">
            <button type="button" class="kwi-close" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          </header>
          <nav class="kwi-tabs">
            <button v-for="[id, label] in TABS" :key="id" type="button" :class="{ 'is-on': tab === id }" @click="tab = id">{{ label }}</button>
          </nav>

          <div class="kwi-body">
            <template v-if="tab === 'pays'">
              <p class="kwi-lead">Matching symbols on reels next to each other, from the left, pay for every way they connect. These are the pays for one way at a bet of {{ formatNumber(props.bet) }}.</p>
              <div class="kwi-pays">
                <div v-for="row in rows" :key="row.art" class="kwi-pay">
                  <span class="kwi-sym" :style="{ backgroundImage: `url(${kwArt(`sym-${row.art}`)})` }" role="img" :aria-label="row.name" />
                  <dl>
                    <div v-for="p in row.pays" :key="p.count"><dt>{{ p.count }}</dt><dd>{{ formatNumber(p.pay * props.bet) }}</dd></div>
                  </dl>
                </div>
              </div>
              <div class="kwi-row">
                <span class="kwi-sym" :style="{ backgroundImage: `url(${kwArt('sym-wild')})` }" />
                <p><b>Wild</b> stands in for every symbol that pays. It lands on the top reel, and wherever the Kraken leaves one.</p>
              </div>
              <div class="kwi-row">
                <span class="kwi-sym" :style="{ backgroundImage: `url(${kwArt('sym-scatter')})` }" />
                <p><b>Bathysphere</b> is the scatter. It never bursts, so one can still join in a later tumble. {{ KW_SCATTERS_FOR_DEEP }} or more start The Deep.</p>
              </div>
            </template>

            <template v-else-if="tab === 'kraken'">
              <p class="kwi-lead">When a spin lands, something may be awake behind the glass. Its moves strike apart or together.</p>
              <article class="kwi-move"><img :src="kwArt('title-slam')" alt="Slam"><p>An arm crashes up through the frame, hooks one to three reels and tears them open to seven symbols high.</p></article>
              <article class="kwi-move"><img :src="kwArt('title-ink')" alt="Ink"><p>The board goes black. Part of it comes back as mystery symbols that all turn into the same one.</p></article>
              <article class="kwi-move"><img :src="kwArt('title-grab')" alt="Grab"><p>Arms creep in and squeeze up to three cells into wilds. They hold those wilds in place for {{ KW_GRAB_TUMBLES }} tumbles, win or not.</p></article>
              <h3>Tumbles</h3>
              <p>Winning symbols burst. New ones drop in from above, the top reel slides in from the right, and the multiplier on the left dial goes up by one. That repeats until nothing wins. In the base game the multiplier starts at ×1 on every spin.</p>
            </template>

            <template v-else-if="tab === 'deep'">
              <p class="kwi-lead">{{ KW_SCATTERS_FOR_DEEP }}, 5 or 6 bathyspheres cut the bell loose for {{ KW_DEEP_SPINS.join(', ') }} free spins. The multiplier never resets, and every tumble sinks you deeper.</p>
              <ol class="kwi-marks">
                <li v-for="mark in KW_MARKS" :key="mark.id">
                  <b>{{ formatNumber(mark.metres, false) }} m</b>
                  <div><strong>{{ mark.id === 'abyss' || mark.id === 'trench' ? `The ${mark.id}` : mark.id }}</strong><em v-if="mark.spins">+{{ mark.spins }} spins</em><p>{{ PERKS[mark.id] }}</p><small>after {{ mark.tumbles }} tumbles, at ×{{ mark.tumbles + 1 }}</small></div>
                </li>
              </ol>
              <p>There are no scatters in The Deep, and the reels land lower under the pressure until a mark or the Kraken opens them.</p>
              <h3>Buy the dive</h3>
              <p><b>The Deep</b>, {{ KW_BUY_COSTS.deep }}× your bet: a spin with at least {{ KW_SCATTERS_FOR_DEEP }} bathyspheres. <b>Midnight dive</b>, {{ KW_BUY_COSTS.midnight }}× your bet: start at {{ formatNumber(KW_MARKS[1]!.metres, false) }} metres at ×{{ KW_MARKS[1]!.tumbles + 1 }} with a reel held open, on {{ KW_MIDNIGHT_SPINS }} spins.</p>
            </template>

            <template v-else>
              <ul class="kwi-list">
                <li>Reels 1 and 6 show 2 to 7 symbols. Reels 2 to 5 show 1 to 6, plus their symbol on the top reel. Multiply the six heights and you have the ways: 64 to {{ formatNumber(KW_MAX_WAYS, false) }}.</li>
                <li>A symbol’s win is its pay × its ways × the multiplier. Different symbols can win in the same tumble.</li>
                <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
                <li>A round pays at most {{ formatNumber(KW_MAX_WIN, false) }}× your bet. It ends as soon as it gets there.</li>
                <li>RTP {{ rtp }} for spins and about the same for both buys, plus 1% of every bet back in your cage as coins.</li>
                <li>Very high volatility: small wins often, the big ones deep down.</li>
                <li>The server decides the whole round before the reels stop. Turbo, hurrying the reels and skipping only change how fast you see it.</li>
                <li>Space spins, hurries and skips.</li>
              </ul>
            </template>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.kwi { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 12px; background: rgb(0 8 12 / 0.78); color: #f3e4cd; }

.kwi-panel {
  display: flex;
  flex-direction: column;
  width: min(100%, 680px);
  height: min(760px, calc(100dvh - 24px));
  overflow: hidden;
  border-radius: 22px;
  background:
    radial-gradient(120% 60% at 50% 0, rgb(40 150 160 / 0.4), transparent 70%),
    linear-gradient(180deg, #0a3543, #03121a);
  box-shadow: 0 0 0 3px #b57a41, 0 0 0 6px #2f1c0e, 0 30px 90px rgb(0 0 0 / 0.7);
  outline: none;
}

.kwi-head { display: flex; align-items: center; justify-content: center; position: relative; padding: 14px 56px 4px; }
.kwi-logo { width: min(330px, 100%); }
.kwi-close { position: absolute; right: 12px; top: 12px; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; color: #ffdfae; }
.kwi-close:hover { background: rgb(255 180 94 / 0.14); }
.kwi-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; padding: 6px 14px 0; border-bottom: 1px solid rgb(224 162 90 / 0.35); }
.kwi-tabs button { min-height: 44px; padding: 0 4px; font: 900 13px 'Cinzel', Georgia, serif; letter-spacing: 0.04em; color: #9db8b9; border-bottom: 3px solid transparent; }
.kwi-tabs button.is-on { color: #ffd9a0; border-color: #ffb45e; }
.kwi-body { flex: 1; overflow-y: auto; padding: 18px 20px 26px; font-size: 14.5px; line-height: 1.55; }
.kwi-body p { text-wrap: pretty; }
.kwi-body h3 { margin: 22px 0 6px; font: 900 17px 'Cinzel', Georgia, serif; color: #ffd9a0; }
.kwi-body b { color: #ffd9a0; }
.kwi-lead { margin-bottom: 14px; color: #cfe2df; }

.kwi-pays { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 4px 18px; }
.kwi-pay { display: flex; align-items: center; gap: 12px; }
.kwi-sym { flex: none; width: 78px; height: 78px; background-size: 400% 400%; }
.kwi-pay dl { flex: 1; font-size: 13px; line-height: 1.35; }
.kwi-pay dl div { display: flex; justify-content: space-between; gap: 8px; }
.kwi-pay dt { color: #8fb0b2; }
.kwi-pay dd { font-family: 'Alfa Slab One', Georgia, serif; font-weight: 400; color: #ffe3b8; }
.kwi-row { display: flex; align-items: center; gap: 14px; margin-top: 10px; }

.kwi-move { display: grid; grid-template-columns: 132px minmax(0, 1fr); align-items: center; gap: 16px; padding: 14px 0; border-bottom: 1px solid rgb(224 162 90 / 0.18); }
.kwi-move img { width: 100%; max-height: 54px; object-fit: contain; }

.kwi-marks { display: grid; margin: 0 0 16px; border-left: 3px solid #b57a41; }
.kwi-marks li { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 12px; padding: 10px 0 10px 14px; }
.kwi-marks li > b { font: 17px 'Alfa Slab One', Georgia, serif; }
.kwi-marks strong { font: 900 15px 'Cinzel', Georgia, serif; color: #ffd9a0; }
.kwi-marks strong::first-letter { text-transform: uppercase; }
.kwi-marks em { margin-left: 10px; font-style: normal; color: #6fe0d6; }
.kwi-marks small { color: #8fb0b2; font-size: 12px; }
.kwi-list { display: grid; gap: 12px; padding-left: 18px; list-style: disc; }
.kwi-list ::marker { color: #ffb45e; }

.kwi-enter-active, .kwi-leave-active { transition: opacity 0.2s; }
.kwi-enter-active .kwi-panel { transition: transform 0.35s cubic-bezier(0.2, 1.3, 0.4, 1); }
.kwi-enter-from, .kwi-leave-to { opacity: 0; }
.kwi-enter-from .kwi-panel { transform: translateY(40px) scale(0.96); }

@media (max-width: 480px) {
  .kwi-body { padding: 14px 14px 22px; }
  .kwi-tabs { padding-inline: 6px; }
  .kwi-tabs button { font-size: 11.5px; }
  .kwi-pays { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 12px; }
  .kwi-pay { gap: 6px; }
  .kwi-sym { width: 60px; height: 60px; }
  .kwi-pay dl { font-size: 12px; }
  .kwi-move { grid-template-columns: 96px minmax(0, 1fr); gap: 12px; }
}
</style>
