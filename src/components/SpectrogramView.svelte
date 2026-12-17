<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { rt } from '../runtime.svelte';
  import { settings } from '../settings.svelte';
  import { state } from '../engine/state';
  import Tuner from './Tuner.svelte';
  import { applyAnalysis, applyReferencePitch, applySmooth, initEngine, rebuildColors, resetFreqWindow } from '../engine/render';
  import { requestFull, requestOverlay } from '../engine/viewport';
  import { fullscreenSupported, goLive, toggleFullscreen, toggleImmersive, togglePause } from '../actions';

  let host: HTMLDivElement;
  let axisCol: HTMLDivElement;
  let spec: HTMLCanvasElement;
  let over: HTMLCanvasElement;
  let axis: HTMLCanvasElement;
  let playerBox: HTMLDivElement;

  onMount(() => initEngine({ host, axisCol, spec, over, axis }));

  // 設定が変わったら、必要な部分だけエンジンに反映する
  $effect(() => {
    void [settings.scale, settings.fmin, settings.fmax, settings.axisMode, rt.sampleRate];
    untrack(resetFreqWindow);
  });
  // 時間軸の拡大率が変わったら(プリセットや読み込みによる変更も含め)描き直す
  $effect(() => {
    void settings.zoom;
    untrack(() => {
      requestFull();
      requestOverlay();
    });
  });
  $effect(() => {
    void [settings.fft, settings.analysis, settings.channels];
    untrack(applyAnalysis);
  });
  $effect(() => {
    void settings.a4;
    untrack(applyReferencePitch);
  });
  // 表示だけが変わる設定(ラベル・倍音)は、オーバーレイを描き直す
  $effect(() => {
    void [settings.labels, settings.harmonics, settings.tuner];
    untrack(() => {
      if (!settings.harmonics) state.pinF = null;
      requestOverlay();
    });
  });
  // 再生プレーヤー(ファイル入力時)は、作った要素をそのまま置く
  $effect(() => {
    playerBox.replaceChildren(...(rt.player ? [rt.player] : []));
  });
  $effect(() => {
    void settings.smooth;
    untrack(applySmooth);
  });
  $effect(() => {
    void [settings.colormap, settings.dbMin, settings.dbMax];
    untrack(rebuildColors);
  });
</script>

<main>
  <div id="axisCol" bind:this={axisCol}><canvas bind:this={axis}></canvas></div>
  <div id="host" bind:this={host}>
    <canvas bind:this={spec}></canvas>
    <canvas id="over" bind:this={over}></canvas>
    <div id="playerBox" class="dim" bind:this={playerBox}></div>
    {#if settings.tuner}<Tuner />{/if}
    {#if !rt.everStarted}
      <div id="hint">
        <div class="hintBody">
          入力を選んで <b>「開始」</b> を押してください。<br />
          PCの再生音は、<b>ループバック入力デバイス</b>(BlackHole / Loopback / ステレオミキサー / VB-CABLE など)を選ぶか、<br />
          <b>「タブ・画面の音声を共有」</b>(Chrome/Edge)で取り込めます。<br />
          音声ファイルはこの画面にドラッグ&amp;ドロップしても再生・解析できます。<br />
          用途のボタンで設定をまとめて切り替えられます。<span class="only-kbd"><b>?</b> でショートカット一覧。</span>
        </div>
      </div>
    {/if}
    {#if rt.silent}
      <div class="notice" role="status">
        このデバイスには音が流れていないようです。<span class="sub">入力デバイスの選択・音量・共有時の「音声も共有」を確認してください。</span>
      </div>
    {/if}
    {#if rt.paused && rt.behind > 0.3}
      <button class="live" onclick={goLive}>▶ ライブに戻る({rt.behind.toFixed(1)} 秒前を表示中)</button>
    {/if}
    {#if rt.immersive}
      <div class="floating dim">
        <button onclick={togglePause}>{rt.paused ? '再開' : '止める'}</button>
        {#if fullscreenSupported()}
          <button onclick={toggleFullscreen}>{rt.fullscreen ? '全画面を終了' : '全画面'}</button>
        {/if}
        <button onclick={toggleImmersive}>メニューを表示</button>
      </div>
    {/if}
  </div>
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 64px 1fr;
    padding: 8px max(12px, env(safe-area-inset-right)) 4px env(safe-area-inset-left);

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      grid-template-columns: 52px 1fr;
      padding: 6px max(6px, env(safe-area-inset-right)) 2px env(safe-area-inset-left);
    }
  }

  /* 表示に集中: ヘッダー・フッターが無いので、画面の端の切り欠きを避ける */
  :global(#app.immersive) main {
    padding-top: max(8px, env(safe-area-inset-top));
    padding-bottom: max(8px, env(safe-area-inset-bottom));
  }

  /* 左の周波数軸 */
  #axisCol {
    position: relative;

    canvas {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
    }
  }

  /* スペクトログラムと、その上に重ねる部品。 --inset: 重ねる部品と枠との間隔。 --tuner-w: チューナーの幅 */
  #host {
    --inset: 8px;
    --tuner-w: 168px;
    position: relative;
    border: 1px solid var(--line);
    background: #000;
    border-radius: 4px;
    overflow: hidden;

    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
    }
  }

  #over {
    cursor: crosshair;
    touch-action: none;

    /* ドラッグ中(gesture.ts が付け外しする) */
    &:global(.grabbing) {
      cursor: grabbing;
    }
  }

  /* 再生プレーヤー: 左上に重ねる(出し入れでレイアウトの高さが変わらないように) */
  #playerBox {
    --dim: 0.55;
    position: absolute;
    left: var(--inset);
    top: var(--inset);
    max-width: calc(100% - 2 * var(--inset));

    /* プレーヤーは audio.ts が作って入れる */
    :global(audio) {
      display: block;
      height: 30px;
      width: 340px;
      max-width: 100%;
    }
  }

  #playerBox:empty,
  :global(#app.immersive) #playerBox {
    display: none;
  }

  /* チューナー(右上)と重ならないよう、そのぶん幅を詰める(間隔は左・間・右の 3 つ) */
  #host:has(:global(#tuner)) #playerBox {
    max-width: calc(100% - var(--tuner-w) - 3 * var(--inset));
  }

  /* 表示に集中しているときの操作ボタン(右上) */
  .floating {
    position: absolute;
    right: var(--inset);
    top: var(--inset);
    display: flex;
    gap: 6px;
  }

  /* 一時停止中の「ライブに戻る」 */
  button.live {
    white-space: nowrap;
    position: absolute;
    left: 50%;
    bottom: 34px;
    transform: translateX(-50%);
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
    font-weight: 600;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.5);
  }

  /* 無音の案内 */
  .notice {
    position: absolute;
    left: 50%;
    top: 12px;
    transform: translateX(-50%);
    max-width: min(560px, calc(100% - 24px));
    background: rgb(from var(--bg) r g b / 0.88);
    border: 1px solid var(--warn-line);
    border-radius: 10px;
    padding: 8px 14px;
    text-align: center;
    pointer-events: none;
    line-height: 1.6;

    .sub {
      display: block;
      color: var(--muted);
      font-size: 12px;
    }
  }

  /* 始める前の案内 */
  #hint {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: var(--muted);
    padding: 24px;
    pointer-events: none;
    line-height: 1.9;

    b {
      color: var(--text);
    }

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      font-size: 12px;
      padding: 12px;
      line-height: 1.7;

      br {
        display: none;
      }
    }
    @media (max-height: 520px) and (orientation: landscape) {
      font-size: 11px;
      line-height: 1.5;
      padding: 6px;
    }
  }

  .hintBody {
    max-width: min(640px, 100%);
    background: rgb(from var(--bg) r g b / 0.82);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 16px 20px;
  }

  /* キーボードが無い端末では、キー操作の案内を出さない */
  .only-kbd {
    @media (pointer: coarse) {
      display: none;
    }
  }
</style>
