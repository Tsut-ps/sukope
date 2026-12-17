<script lang="ts">
  import { activePreset, applyPreset, canRevert, PRESETS } from '../presets.svelte';

  const active = $derived(activePreset());
</script>

<div class="presets" role="group" aria-label="用途プリセット">
  <span class="presetLabel">用途</span>
  {#each PRESETS as p, i (p.id)}
    <button class="chip" class:on={active === p.id} title="{p.hint}({i + 1}){active === p.id && canRevert() ? ' ・ もう一度押すと元の設定に戻る' : ''}" onclick={() => applyPreset(p.id)}>
      {p.label}
    </button>
  {/each}
</div>

<style>
  .presets {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      order: 5;
      flex: 1 1 230px;
      min-width: 0;
    }
    @media (max-height: 520px) and (orientation: landscape) {
      order: 0;
      flex: 0 1 auto;
    }
  }

  .presetLabel {
    color: var(--muted);
    white-space: nowrap;

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      display: none;
    }
  }

  button.chip {
    border-radius: 999px;
    padding: 3px 14px;
    white-space: nowrap;

    &.on {
      background: var(--on);
      border-color: var(--accent);
      color: var(--accent);
      font-weight: 600;
    }

    @media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
      padding: 5px 8px;
      font-size: 13px;
    }
  }
</style>
