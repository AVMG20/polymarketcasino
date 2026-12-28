<script setup lang="ts" generic="T extends string">
// Candy Madness' dialog: a slab of vanilla in a chocolate frame, icing running over the top.
import { XIcon } from 'lucide-vue-next'
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { candyAsset } from '~/utils/slots/candymadness-art'

defineProps<{ label: string, tabs?: readonly (readonly [T, string])[], wide?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const tab = defineModel<T>('tab')
const art = {
    '--drip': `url(${candyAsset('drip')})`,
    '--knob': `url(${candyAsset('knob')})`,
    '--pill': `url(${candyAsset('pill')})`,
    '--pill-green': `url(${candyAsset('pill-green')})`,
    '--pill-pale': `url(${candyAsset('pill-pale')})`
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="cd-veil" />
      <DialogContent class="cd" :class="{ 'is-wide': wide }" :style="art" :aria-describedby="undefined">
        <header class="cd-head">
          <DialogTitle class="cd-title">{{ label }}</DialogTitle>
          <DialogClose class="cd-close" aria-label="Close"><XIcon /></DialogClose>
        </header>
        <div v-if="tabs" class="cd-tabs" role="tablist">
          <button v-for="[id, name] in tabs" :key="id" type="button" role="tab" :aria-selected="tab === id" @click="tab = id">{{ name }}</button>
        </div>
        <div class="cd-body"><slot /></div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
.cd-veil { position: fixed; inset: 0; z-index: 100; background: rgb(58 8 60 / 0.62); animation: cd-in 0.18s ease-out; }
.cd {
  --fat: 'Bagel Fat One', system-ui, sans-serif;
  --choc: #4f2015;
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 101;
  display: flex;
  width: min(480px, calc(100vw - 20px));
  max-height: calc(100dvh - 20px);
  flex-direction: column;
  overflow: hidden;
  translate: -50% -50%;
  border: 9px solid var(--choc);
  border-radius: 34px;
  background: #fff4e0;
  box-shadow: inset 0 0 0 3px #f3d3a4, inset 0 3px 0 5px rgb(255 255 255 / 0.7), 0 6px 0 #32110a, 0 24px 60px rgb(40 0 40 / 0.55);
  font-family: 'Fredoka', system-ui, sans-serif;
  color: #5b2a1c;
  outline: none;
  animation: cd-pop 0.34s cubic-bezier(0.2, 1.5, 0.4, 1);
}
.cd.is-wide { width: min(680px, calc(100vw - 20px)); }
.cd-head { position: relative; display: flex; flex: none; align-items: center; justify-content: space-between; gap: 12px; padding: 42px 12px 10px 22px; background: linear-gradient(#7a3a27, #572418); box-shadow: 0 4px 0 #f3d3a4; }
.cd-head::before { content: ''; position: absolute; inset: 0 0 auto; height: 57px; background: var(--drip) 0 0 / 200px 57px repeat-x; filter: drop-shadow(0 3px 1px rgb(40 8 0 / 0.4)); pointer-events: none; }
.cd-head > * { position: relative; }
.cd-title { font: 27px/1 var(--fat); color: #fff4e0; text-shadow: 0 3px 0 #32110a; }
.cd-close { display: grid; width: 48px; height: 48px; flex: none; place-items: center; background: var(--knob) center / 100% no-repeat; color: #fff; transition: transform 0.12s; }
.cd-close svg { width: 22px; height: 22px; stroke-width: 3.4; filter: drop-shadow(0 2px 0 rgb(5 70 100 / 0.7)); }
.cd-close:hover { transform: scale(1.08); }
.cd-tabs { display: flex; flex: none; gap: 8px; padding: 18px 20px 2px; }
.cd-tabs button { min-height: 44px; flex: 1; border-radius: 22px; background: #ffe2bb; font: 17px/1 var(--fat); color: #9a5332; transition: background-color 0.15s; }
.cd-tabs button[aria-selected='true'] { background: #ff2f86; box-shadow: inset 0 3px 0 rgb(255 255 255 / 0.45), inset 0 -4px 0 rgb(140 0 70 / 0.35); color: #fff; text-shadow: 0 2px 0 rgb(140 0 70 / 0.6); }
.cd-body { display: flex; min-height: 0; flex-direction: column; gap: 14px; overflow-y: auto; padding: 20px; font-size: 15px; line-height: 1.5; }
.cd-tabs + .cd-body { padding-top: 14px; }
.cd-body p { text-wrap: pretty; }
.cd-body b { font-weight: 600; color: #3c140b; }
.cd button:focus-visible { outline: 3px solid #1489c9; outline-offset: 2px; }
/* A hard sweet to press. */
.cd-pill { min-height: 52px; border: 18px solid transparent; border-width: 6px 22px; border-image: var(--pill) 48 60 fill / 24px 28px stretch; font: 20px/1 var(--fat); color: #fff; text-shadow: 0 2px 0 rgb(110 0 50 / 0.65); transition: transform 0.12s, filter 0.15s; }
.cd-pill.is-green { border-image-source: var(--pill-green); text-shadow: 0 2px 0 rgb(10 80 0 / 0.7); }
.cd-pill:hover:not(:disabled) { filter: brightness(1.07); }
.cd-pill:active:not(:disabled) { transform: scale(0.96); }
.cd-pill:disabled { filter: grayscale(0.75) brightness(0.95); }
@media (max-height: 480px) {
  .cd-head { padding: 24px 8px 4px 18px; }
  .cd-head::before { height: 38px; background-size: 134px 38px; }
  .cd-close { width: 44px; height: 44px; }
  .cd-title { font-size: 22px; }
}
@keyframes cd-in { from { opacity: 0; } }
@keyframes cd-pop { from { opacity: 0; transform: scale(0.86) translateY(20px); } }
@media (prefers-reduced-motion: reduce) { .cd, .cd-veil { animation: none; } }
</style>
