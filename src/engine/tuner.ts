/** チューナー: 時間波形から音程を求める。直近の中央値で安定させて、画面側(rt.pitch)へ渡す。 */
import { state } from './state';
import { rt } from '../runtime.svelte';
import { settings } from '../settings.svelte';
import { detectPitch, median } from './pitch';
import { hzToMidi } from './notes';

/** 中央値を取る、直近の音程の数 */
const RECENT_COUNT = 5;
const recent: number[] = [];
/** 最後に音程を検出できたときの明瞭度 */
let lastClarity = 0;

/** 時間波形を読んで音程を求め、表示を更新する */
export function updateTuner(): void {
  const an = state.pitchAn;
  if (!an || !settings.tuner) {
    clearTuner();
    if (rt.pitch) rt.pitch = null;
    return;
  }
  an.getFloatTimeDomainData(state.pitchBuf);
  const p = detectPitch(state.pitchBuf, rt.sampleRate);
  if (p) {
    recent.push(p.f);
    if (recent.length > RECENT_COUNT) recent.shift();
    lastClarity = p.clarity;
  } else {
    // 検出できないときは古いものから捨てる(音が止まったら、少し遅れて表示が消える)
    recent.shift();
  }
  showMedian();
}

function showMedian(): void {
  const f = median(recent);
  if (f == null) {
    if (rt.pitch) rt.pitch = null;
    return;
  }
  const m = hzToMidi(f);
  const midi = Math.round(m);
  rt.pitch = { f, midi, cents: (m - midi) * 100, clarity: lastClarity };
}

/** ためた音程を捨てる(次の入力の最初に、前の音程が混ざらないように) */
export function clearTuner(): void {
  recent.length = 0;
}
