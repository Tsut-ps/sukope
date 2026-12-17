<script lang="ts">
  import { rt } from '../runtime.svelte';
  import { noteLang } from '../settings.svelte';
  import { noteName } from '../engine/notes';
  import { fmtHz } from '../engine/format';

  /** このずれ(セント)以内なら「合っている」 */
  const IN_TUNE = 5;
  const p = $derived(rt.pitch);
  const cents = $derived(p ? Math.max(-50, Math.min(50, p.cents)) : 0);
  const sign = (c: number): string => (c >= 0 ? '+' : '−') + Math.abs(Math.round(c));
  let needle: HTMLDivElement;

  // CSP で inline style を使えないので、DOM のプロパティとして位置を設定する
  $effect(() => {
    needle.style.left = `${50 + cents}%`;
  });
</script>

<div id="tuner" class:on={!!p} class:ok={!!p && Math.abs(p.cents) <= IN_TUNE} role="status" aria-label="チューナー">
  <div class="note">{p ? noteName(p.midi, noteLang()) : '—'}</div>
  <div class="hz">{p ? fmtHz(p.f) : '音を鳴らしてください'}</div>
  <div class="meter"><div class="mid"></div><div class="needle" bind:this={needle}></div></div>
  <div class="cents">{p ? `${sign(p.cents)} セント` : ''}</div>
</div>

<style>
  /* スペクトログラムの右上に重ねる。位置と幅の変数は SpectrogramView の #host で決める */
  #tuner {
    position: absolute;
    top: var(--inset);
    right: var(--inset);
    width: var(--tuner-w);
    padding: 8px 10px 10px;
    background: rgb(from var(--bg) r g b / 0.86);
    border: 1px solid var(--line);
    border-radius: 10px;
    text-align: center;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  /* 音名。音が無いときは薄く、合っているときは緑 */
  .note {
    font-size: 34px;
    font-weight: 700;
    line-height: 1.1;
    color: var(--muted);
  }

  #tuner.on .note {
    color: var(--text);
  }

  #tuner.ok .note {
    color: var(--ok);
  }

  .hz {
    font-size: 12px;
    color: var(--muted);
    min-height: 1.4em;
  }

  /* ずれのメーター: 中央の緑の線と、ずれに合わせて動く針 */
  .meter {
    position: relative;
    height: 14px;
    margin-top: 6px;

    &::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: 6px;
      height: 2px;
      background: var(--meter);
    }
  }

  .mid {
    position: absolute;
    left: 50%;
    top: 0;
    width: 2px;
    height: 14px;
    margin-left: -1px;
    background: var(--ok);
  }

  .needle {
    position: absolute;
    top: 1px;
    width: 4px;
    height: 12px;
    margin-left: -2px;
    border-radius: 2px;
    background: var(--accent);
  }

  #tuner.ok .needle {
    background: var(--ok);
  }

  .cents {
    font-size: 12px;
    color: var(--muted);
    min-height: 1.4em;
    margin-top: 2px;
  }
</style>
