/**
 * Début de chaque vers quand la voix ne fournit pas de repères (voix OpenAI) : on répartit la durée selon
 * la longueur des vers, en s'appuyant sur les silences réellement présents dans l'audio.
 */
import type { SpokenLine } from './ssml';
import type { Mark } from './timeline';

/** Un silence : début et fin, en secondes. */
export type Gap = [start: number, end: number];

const WINDOW = 0.02;
const MIN_GAP = 0.12;

/** Silences d'au moins 0,12 s, relativement au volume moyen de la voix. */
export function findGaps(samples: Float32Array, sampleRate: number): Gap[] {
  const size = Math.round(sampleRate * WINDOW);
  const levels: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let k = i; k < i + size; k++) sum += samples[k] * samples[k];
    levels.push(Math.sqrt(sum / size));
  }
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.9)] ?? 0;
  const gaps: Gap[] = [];
  let start = -1;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && levels[i] <= loud * 0.06;
    if (quiet && start < 0) start = i;
    if (!quiet && start >= 0) {
      if ((i - start) * WINDOW >= MIN_GAP) gaps.push([start * WINDOW, i * WINDOW]);
      start = -1;
    }
  }
  return gaps;
}

/** Pas des débuts possibles hors silence, et leur pénalité (un vers commence plutôt après un silence). */
const STEP = 0.1;
const NO_GAP = 0.15;
/** Pénalité réduite quand aucune pause n'a été demandée : une virgule au milieu du vers ne doit pas l'emporter. */
const NO_GAP_FLOWING = 0.02;

/** Choisit la suite de débuts dont les durées s'accordent le mieux avec la longueur des vers. */
export function estimateMarks(lines: SpokenLine[], duration: number, gaps: Gap[]): Mark[] {
  if (!lines.length) return [];
  const first = gaps[0] && gaps[0][0] < 0.05 ? gaps[0][1] : 0;
  const lastGap = gaps[gaps.length - 1];
  const end = lastGap && lastGap[1] > duration - 0.05 && lastGap[0] > first ? lastGap[0] : duration;
  const pauses = lines.slice(1).reduce((n, l) => n + l.pause / 1000, 0);
  const chars = lines.reduce((n, l) => n + l.chars, 0);
  const perChar = Math.max((end - first) * 0.3, end - first - pauses) / chars;
  /** Durée attendue du vers k, pause suivante comprise. */
  const expected = lines.map((l, k) => l.chars * perChar + (lines[k + 1]?.pause ?? 0) / 1000);

  const points = gaps
    .filter(([, e]) => e > first && e < end)
    .map(([s, e]) => ({ at: e, length: e - s }))
    .concat(Array.from({ length: Math.floor((end - first) / STEP) }, (_, i) => ({ at: first + (i + 1) * STEP, length: 0 })))
    .sort((a, b) => a.at - b.at);
  const times = [first, ...points.map((p) => p.at)];
  const misfit = (time: number, k: number) => ((time - expected[k]) / expected[k]) ** 2;

  // Programmation dynamique : best[j] = meilleur coût si le vers k commence au point j.
  let best = times.map((_, j) => (j ? Infinity : 0));
  const from: Int32Array[] = [];
  for (let k = 1; k < lines.length; k++) {
    const next = times.map(() => Infinity);
    const back = new Int32Array(times.length);
    const pause = lines[k].pause / 1000;
    let low = 0;
    for (let j = 1; j < times.length; j++) {
      const { length } = points[j - 1];
      const missing = pause ? NO_GAP : NO_GAP_FLOWING;
      const penalty = !length ? missing : length < pause * 0.6 ? missing / 2 : 0;
      while (times[j] - times[low] > expected[k - 1] * 4) low++;
      for (let i = low; i < j; i++) {
        const cost = best[i] + misfit(times[j] - times[i], k - 1) + penalty;
        if (cost < next[j]) {
          next[j] = cost;
          back[j] = i;
        }
      }
    }
    best = next;
    from.push(back);
  }

  let j = 0;
  let total = Infinity;
  best.forEach((cost, i) => {
    const c = cost + misfit(end - times[i], lines.length - 1);
    if (c < total) [total, j] = [c, i];
  });
  const starts = Array<number>(lines.length);
  if (total === Infinity) {
    // Aucun chemin (audio anormalement court) : simple proportion.
    let at = first;
    lines.forEach((_, k) => {
      starts[k] = at;
      at += expected[k];
    });
  } else {
    for (let k = lines.length - 1; k >= 0; k--) {
      starts[k] = times[j];
      if (k) j = from[k - 1][j];
    }
  }
  return lines.map((l, k) => [l.index, starts[k]]);
}
