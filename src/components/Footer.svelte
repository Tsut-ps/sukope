<script lang="ts">
  import { rt } from '../runtime.svelte';
  import { resetZoom } from '../actions';
  import { BASE_PPS, isNoteMode, noteLang, settings } from '../settings.svelte';
  import { fmtHz } from '../engine/format';
  import { describePitch } from '../engine/notes';
  import LevelBar from './LevelBar.svelte';

  const noteMode = $derived(isNoteMode());
  const seconds = $derived(rt.widthCss ? (rt.widthCss / (BASE_PPS * settings.zoom)).toFixed(1) : '');
  const zoomed = $derived(settings.zoom !== 1 || rt.zoomF > 1.01);
</script>

<!-- 周波数と音名。音名モードでは音名を、ふだんは周波数を太字にして前に置く -->
{#snippet pitch(f: number)}
  {@const note = describePitch(f, noteLang())}
  {#if noteMode}<b>{note}</b> {fmtHz(f)}{:else}<b>{fmtHz(f)}</b> {note}{/if}
{/snippet}

<footer>
  <LevelBar />
  <div class="read">
    <span id="peak">
      ピーク:
      {#if rt.peak}
        {@render pitch(rt.peak.f)}
        / {rt.peak.db.toFixed(0)} dB
      {:else}—{/if}
    </span>
    <span id="hover">
      {#if rt.hover}
        カーソル:
        {@render pitch(rt.hover.f)}
        / {rt.hover.db == null ? '—' : rt.hover.db.toFixed(0) + ' dB'} / {rt.hover.ago.toFixed(1)} 秒前
      {/if}
    </span>
  </div>
  <div class="info">
    <span id="status" class:err={rt.statusErr}>{rt.status}</span>
    <span class="tail">
      {#if zoomed}
        <button class="small" title="ズームを戻す(0 / ダブルクリック / ダブルタップ)" onclick={resetZoom}>
          ズーム 時間×{settings.zoom.toFixed(1)} 周波数×{rt.zoomF.toFixed(1)} ✕
        </button>
      {/if}
      {#if seconds}<span class="muted">表示幅 約 {seconds} 秒</span>{/if}
    </span>
  </div>
</footer>

<style>
  /* 値が変わっても高さが変わらない固定配置。 レベルバー | ピーク・カーソル(縦 2 行) | 状態・ズーム・表示幅 */
  footer {
    background: var(--panel);
    border-top: 1px solid var(--line);
    padding: 6px max(12px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    align-items: center;
    gap: 6px 14px;

    @media (max-width: 1000px) {
      grid-template-columns: auto minmax(0, 1fr);
    }
    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      gap: 4px 12px;
      grid-template-columns: minmax(0, 1fr);
    }
    /* 横向きのスマホ: 縦が低いので、フッターを 1 行に詰める */
    @media (max-height: 520px) and (orientation: landscape) {
      min-height: 0;
      padding-top: 2px;
      padding-bottom: max(2px, env(safe-area-inset-bottom));
      gap: 2px 12px;
      grid-template-columns: auto minmax(0, 1fr);
    }
  }

  /* ピーク・カーソルの読み取り */
  .read {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
  }

  #peak,
  #hover {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    min-height: 1.5em;

    :global(b) {
      color: var(--accent);
      font-weight: 600;
    }
  }

  /* 値が変わっても幅を変えない(折り返しが変わってフッターの高さが揺れるのを防ぐ)。最も長い表示(20.00 kHz レ♯10 +8¢ など)が収まる幅 */
  #peak {
    min-width: min(17.5em, 100%);
  }

  #hover {
    min-width: min(23.5em, 100%);
  }

  /* 状態・ズーム・表示幅 */
  .info {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    gap: 2px;
    min-width: 0;

    @media (max-width: 1000px) {
      grid-column: 1 / -1;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 24px;
    }
  }

  .tail {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    min-height: 24px;
  }

  #status {
    color: var(--muted);
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-height: 1.5em;

    &.err {
      color: var(--err);
    }

    @media (max-width: 1000px) {
      flex: 1;
    }
  }

  button.small {
    padding: 1px 8px;
    font-size: 12px;
    border-radius: 999px;
  }
</style>
