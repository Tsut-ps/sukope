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
