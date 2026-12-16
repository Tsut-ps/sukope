<script lang="ts">
  import { rt } from '../runtime.svelte';
  import { A4_LIST, ANALYSIS_MODES, AXIS_MODES, COLORMAPS, FFT_SIZES, FMAX_LIST, FMIN_LIST, settings } from '../settings.svelte';
  import { placeUnder } from '../popover';

  /** popover を、このボタンの下に出す */
  let { anchor }: { anchor: HTMLElement | undefined } = $props();

  const nyquist = $derived(rt.sampleRate / 2);
  const fmaxHz = $derived(settings.fmax || nyquist);
  const hzLabel = (f: number) => (f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`);
</script>

<div id="settingsPop" class="pop settings" popover onbeforetoggle={(e) => e.newState === 'open' && placeUnder(e.currentTarget, anchor)}>
  <section>
    <h3>解析</h3>
    <div class="field">
      <label for="analysis" title="音階向けは、低音ほど周波数を細かく・高音ほど時間を細かく見ます">方式</label>
      <select id="analysis" bind:value={settings.analysis}>
        {#each ANALYSIS_MODES as m (m.value)}<option value={m.value}>{m.label}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="fft" title="大きいほど周波数の分解能が上がり、時間の分解能は下がります(音階向けのときは自動)">FFT</label>
      <select id="fft" bind:value={settings.fft} disabled={settings.analysis === 'cqt'}>
        {#each FFT_SIZES as n (n)}<option value={n}>{n}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="smooth" title="0で瞬時値、大きいほど時間方向になめらか">平滑化</label>
      <span class="slider">
        <input type="range" id="smooth" min="0" max="0.9" step="0.05" bind:value={settings.smooth} />
        <span class="val">{settings.smooth.toFixed(2)}</span>
      </span>
    </div>
  </section>
  <section>
    <h3>周波数の範囲</h3>
    <div class="field">
      <label for="notes" title="音名にすると左軸が鍵盤になり、ドレミファソラシの線が引かれます(周波数軸は対数固定)">左軸</label>
      <select id="notes" bind:value={settings.axisMode}>
        {#each AXIS_MODES as m (m.value)}<option value={m.value}>{m.label}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="scale">周波数軸</label>
      <select id="scale" bind:value={settings.scale} disabled={settings.axisMode !== 'hz'}>
        <option value="log">対数</option>
        <option value="lin">線形</option>
      </select>
    </div>
    <div class="field">
      <label for="fmin">下限</label>
      <select id="fmin" bind:value={settings.fmin}>
        {#each FMIN_LIST as f (f)}
          <option value={f} disabled={f >= fmaxHz}>{f === 0 ? '0 Hz(対数時は20)' : hzLabel(f)}</option>
        {/each}
      </select>
    </div>
    <div class="field">
      <label for="fmax">上限</label>
      <select id="fmax" bind:value={settings.fmax}>
        {#each FMAX_LIST as f (f)}
          <option value={f} disabled={f !== 0 && f <= settings.fmin}>{f === 0 ? 'ナイキスト' : hzLabel(f)}</option>
        {/each}
      </select>
    </div>
  </section>
  <section>
    <h3>見た目・音</h3>
    <div class="field">
      <label for="map">配色</label>
      <select id="map" bind:value={settings.colormap}>
        {#each COLORMAPS as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="a4" title="音名の基準(A4 の周波数)。ピアノは 440、古楽は 415 など">A4 の基準</label>
      <select id="a4" bind:value={settings.a4}>
        {#each A4_LIST as n (n)}<option value={n}>{n} Hz</option>{/each}
      </select>
    </div>
  </section>
</div>
