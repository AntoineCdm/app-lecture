/**
 * Assemblage de MP3 sans réencodage. Azure renvoie toujours le même format (24 kHz, 48 kbit/s, mono) :
 * chaque trame fait 144 octets et dure 24 ms. On peut donc mettre des trames bout à bout, intercaler
 * des silences et convertir exactement une position en octets en secondes.
 */
const FRAME_BYTES = 144;
const FRAME_SECONDS = 0.024;
/** En-tête MPEG-2 couche III, 48 kbit/s, 24 kHz, sans remplissage (le 4e octet varie : mono, copyright…). */
const HEADER = [0xff, 0xf3, 0x64, 0xc4];
/** Position d'une étiquette « Xing » / « Info » : en-tête (4 octets) + informations mono (9 octets). */
const TAG_OFFSET = 13;

const isFrame = (b: Uint8Array, i: number) => b[i] === HEADER[0] && (b[i + 1] | 1) === HEADER[1] && b[i + 2] === HEADER[2] && b[i + 3] >> 6 === 3;

const isInfoTag = (b: Uint8Array, i: number) => {
  const tag = String.fromCharCode(...b.subarray(i + TAG_OFFSET, i + TAG_OFFSET + 4));
  return tag === 'Xing' || tag === 'Info';
};

export const secondsOf = (frames: Uint8Array) => (frames.length / FRAME_BYTES) * FRAME_SECONDS;

/** Ne garde que les trames sonores : retire étiquettes ID3, trame d'information et octets parasites. */
export function audioFrames(mp3: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [];
  let i = 0;
  if (mp3[0] === 0x49 && mp3[1] === 0x44 && mp3[2] === 0x33) {
    i = 10 + ((mp3[6] << 21) | (mp3[7] << 14) | (mp3[8] << 7) | mp3[9]);
  }
  while (i + FRAME_BYTES <= mp3.length) {
    if (!isFrame(mp3, i)) i++;
    else {
      if (kept.length || !isInfoTag(mp3, i)) kept.push(mp3.subarray(i, i + FRAME_BYTES));
      i += FRAME_BYTES;
    }
  }
  if (!kept.length) throw new Error('Le fichier audio reçu est vide ou dans un format inattendu.');
  return concat(kept);
}

/** Silence arrondi à la trame la plus proche (24 ms). */
export function silence(seconds: number): Uint8Array {
  const out = new Uint8Array(Math.max(0, Math.round(seconds / FRAME_SECONDS)) * FRAME_BYTES);
  for (let i = 0; i < out.length; i += FRAME_BYTES) out.set(HEADER, i);
  return out;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
