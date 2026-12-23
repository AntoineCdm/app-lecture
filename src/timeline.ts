/** Un seul fichier audio pour toute la lecture, et la correspondance entre une position et un vers. */
import { concat, secondsOf, silence } from './mp3';

/** Début d'un vers : [index du vers, secondes]. */
export type Mark = [line: number, seconds: number];

export interface Clip {
  data: Uint8Array;
  marks: Mark[];
}

export interface Segment {
  start: number;
  end: number;
  /** Repères en secondes depuis le début du fichier complet. */
  marks: Mark[];
}

/** Silence entre deux poèmes, en secondes. */
const POEM_GAP = 2.5;

export function buildTimeline(clips: Clip[]): { data: Uint8Array; segments: Segment[] } {
  const parts: Uint8Array[] = [];
  const segments: Segment[] = [];
  let at = 0;
  clips.forEach((clip, i) => {
    const gap = silence(i < clips.length - 1 ? POEM_GAP : 0);
    const end = at + secondsOf(clip.data) + secondsOf(gap);
    segments.push({ start: at, end, marks: clip.marks.map(([line, s]) => [line, at + s]) });
    parts.push(clip.data, gap);
    at = end;
  });
  return { data: concat(parts), segments };
}

/** Marge pour qu'un saut au début d'un vers tombe bien dans ce vers malgré les arrondis. */
const EPSILON = 0.02;

/** Poème et repère (index dans `marks`) à une position donnée. */
export function locate(segments: Segment[], time: number): { segment: number; mark: number } {
  const t = time + EPSILON;
  let segment = segments.findIndex((s) => t < s.end);
  if (segment < 0) segment = segments.length - 1;
  const marks = segments[segment]?.marks ?? [];
  let mark = 0;
  while (mark + 1 < marks.length && marks[mark + 1][1] <= t) mark++;
  return { segment, mark };
}
