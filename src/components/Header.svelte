<script lang="ts">
  import { onMount } from 'svelte';
  import { rt, ui } from '../runtime.svelte';
  import { resetSettings, settings } from '../settings.svelte';
  import { start, stop, startFile } from '../engine/audio';
  import {
    fullscreenSupported,
    savePng,
    toggleFullscreen,
    toggleChannels,
    toggleHarmonics,
    toggleHelp,
    toggleImmersive,
    toggleLabels,
    togglePause,
    toggleStart,
    toggleTuner,
  } from '../actions';
  import PresetBar from './PresetBar.svelte';
  import SettingsPopover from './SettingsPopover.svelte';
  import Icon from './Icon.svelte';
  import { closePopovers, placeUnder } from '../popover';

  let fileInput = $state<HTMLInputElement>();
  let settingsBtn = $state<HTMLButtonElement>();
  let menuBtn = $state<HTMLButtonElement>();
  const displaySupported = !!navigator.mediaDevices?.getDisplayMedia;

  onMount(() => {
    ui.pickFile = () => fileInput?.click();
  });

  function onFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) void startFile(f);
    input.value = '';
  }
</script>

<header>
  <div class="bar">
    <div class="grp src">
      <select id="source" aria-label="入力" bind:value={settings.source} onchange={() => stop()}>
        <option value="device">入力デバイス(マイク/ループバック)</option>
        <option value="display" disabled={!displaySupported}>
          タブ・画面の音声を共有{displaySupported ? '' : '(この環境では非対応)'}
        </option>
        <option value="file">音声ファイル</option>
      </select>
      {#if settings.source === 'device'}
        <!-- 取り込み中に変えたら、選んだデバイスで取り込み直す -->
        <select id="device" aria-label="デバイス" bind:value={settings.deviceId} onchange={() => { if (rt.running) void start(); }}>
          <option value="">既定の入力</option>
          {#each rt.devices as d (d.id)}
            <option value={d.id}>{d.label}</option>
          {/each}
        </select>
      {:else if settings.source === 'file'}
        <label class="btn" for="file">ファイルを選択…</label>
        <input type="file" id="file" accept="audio/*,video/*" class="hidden" bind:this={fileInput} onchange={onFile} />
        <span class="muted fname">{rt.fileName || '(ここへドロップも可)'}</span>
      {/if}
    </div>
    <div class="grp run">
      <button class="primary" class:on={rt.running} onclick={toggleStart}>
        {rt.running ? '停止' : '開始'}
      </button>
      <button title="スペースキーでも切り替え" onclick={togglePause}>{rt.paused ? '再開' : '止める'}</button>
    </div>
    <PresetBar />
    <span class="grow"></span>
    <div class="tgls" role="group" aria-label="表示の切り替え">
      <button class="ibtn" class:on={settings.labels} aria-pressed={settings.labels} title="音名ラベル(B)" onclick={toggleLabels}>
        <Icon name="labels" /><span class="sr">音名ラベル</span>
      </button>
      <button class="ibtn" class:on={settings.harmonics} aria-pressed={settings.harmonics} title="倍音マーカー: クリックした周波数を基音にして倍音の線を引く(K)" onclick={toggleHarmonics}>
        <Icon name="harmonics" /><span class="sr">倍音</span>
      </button>
      <button class="ibtn" class:on={settings.tuner} aria-pressed={settings.tuner} title="チューナー(T)" onclick={toggleTuner}>
        <Icon name="tuner" /><span class="sr">チューナー</span>
      </button>
      <button class="ibtn" class:on={settings.channels === 'lr'} aria-pressed={settings.channels === 'lr'} title="左右を上下に分ける(D)" onclick={toggleChannels}>
        <Icon name="lr" /><span class="sr">左右分け</span>
      </button>
    </div>
    <div class="acts">
      <button class="ibtn wide" bind:this={settingsBtn} popovertarget="settingsPop" title="解析・範囲・見た目の設定">
        <Icon name="settings" /><span class="lbl">設定</span>
      </button>
      <button class="ibtn" title="ヘッダーとフッターを隠す(H)" onclick={toggleImmersive}>
        <Icon name="focus" /><span class="sr">表示に集中</span>
      </button>
      <button class="ibtn" bind:this={menuBtn} popovertarget="menuPop" aria-label="その他" title="その他">
        <Icon name="more" />
      </button>
    </div>
  </div>

  <SettingsPopover anchor={settingsBtn} />

  <div id="menuPop" class="pop menu" popover onbeforetoggle={(e) => e.newState === 'open' && placeUnder(e.currentTarget, menuBtn)}>
    <button onclick={() => (closePopovers(), savePng())}>PNG保存<kbd>P</kbd></button>
    {#if fullscreenSupported()}
      <button onclick={() => (closePopovers(), toggleFullscreen())}>{rt.fullscreen ? '全画面を終了' : '全画面'}<kbd>F</kbd></button>
    {/if}
    <button onclick={() => (closePopovers(), toggleHelp())}>ショートカット一覧<kbd>?</kbd></button>
    {#if rt.installable}
      <button onclick={() => (closePopovers(), ui.install())}>アプリとして追加</button>
    {/if}
    <hr />
    <button title="解析・範囲・配色などを初期値に戻す(入力の選択は残します)" onclick={() => (closePopovers(), resetSettings())}>設定を初期化</button>
  </div>
</header>
