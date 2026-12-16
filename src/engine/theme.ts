/**
 * キャンバスに描く色。
 * 画面(CSS)と同じ役割の色は、style.css の :root と同じ値にそろえる(変えるときは両方を直す)
 */
export const COLOR = {
  // style.css の :root と共通
  bg: '#0e1116', // --bg
  line: '#2a313c', // --line
  lineHi: '#4a5566', // --line-hi
  text: '#e6e9ef', // --text
  muted: '#8b93a1', // --muted
  accent: '#ff9f43', // --accent
  panelTrans: 'rgba(14,17,22,.88)', // --bg を半透明にしたもの

  // 左軸
  axisUnit: '#5d6676',
  keyBed: '#0b0d11',
  whiteKey: '#d9dde4',
  blackKey: '#1b2029',
  keyC: '#9a3412',
  keyName: '#3b4350',

  // スペクトログラムの上の文字と線
  ink: '#fff',
  inkSub: '#c3cad6',
  halo: 'rgba(0,0,0,.7)', // 文字の縁取り
  timeHalo: 'rgba(0,0,0,.65)',
  timeLabel: 'rgba(255,255,255,.72)',
  gridFreq: 'rgba(255,255,255,.10)',
  gridNote: 'rgba(255,255,255,.08)',
  gridC: 'rgba(255,159,67,.34)', // --accent を半透明にしたもの
  gridTime: 'rgba(255,255,255,.07)',
  cursor: 'rgba(255,255,255,.55)',
  harmonic1: 'rgba(255,255,255,.9)',
  harmonicN: 'rgba(255,255,255,.7)',
  harmonicPreview: 'rgba(255,255,255,.35)',
} as const;
