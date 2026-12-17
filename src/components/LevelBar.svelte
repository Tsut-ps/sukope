<script lang="ts">
  import { onMount } from 'svelte';
  import { rt } from '../runtime.svelte';
  import { settings } from '../settings.svelte';
  import { drawLevel, initLevel } from '../engine/level';

  let canvas: HTMLCanvasElement;

  onMount(() => initLevel(canvas));

  // dB 範囲・配色・現在のレベルが変わったら描き直す
  $effect(() => {
    void [settings.dbMin, settings.dbMax, settings.colormap, rt.level];
    drawLevel();
  });
</script>

<canvas
  id="lvl"
  tabindex="0"
  bind:this={canvas}
  title="レベルバー: ▼のハンドルをドラッグして dB の上限・下限を設定(ダブルクリックでリセット)。白線は現在のピークレベル。フォーカス中は ←→ で値を変更、↑↓ でハンドル切替(Shiftで5dB刻み)"
></canvas>

<style>
  #lvl {
    display: block;
    width: 320px;
    max-width: 100%;
    height: 52px;
    cursor: ew-resize;
    touch-action: none;
    border-radius: 6px;

    &:focus-visible {
      outline: 1px solid var(--accent);
    }

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      width: 100%;
    }
    @media (max-height: 520px) and (orientation: landscape) {
      width: 300px;
    }
  }
</style>
