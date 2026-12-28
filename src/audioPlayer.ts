/**
 * Lecture d'audio généré (voix Azure). Tous les poèmes demandés sont réunis dans un seul fichier avant de
 * commencer : iOS peut bloquer le passage d'un fichier au suivant quand l'écran est éteint.
 */
import { getClip } from './azure';
import type { VoiceSettings } from './db';
import { silence } from './mp3';
import { buildTimeline, locate, type Clip, type Segment } from './timeline';
import { INITIAL, type PlayItem, type PlayerState } from './speech';

/** Au-delà de ce délai dans un poème, « précédent » revient à son début. */
const RESTART_AFTER = 4;

const audioUrl = (data: Uint8Array) => URL.createObjectURL(new Blob([data as BlobPart], { type: 'audio/mpeg' }));

/** Réglages qui obligent à régénérer l'audio : tous, sauf la vitesse. */
const soundOf = ({ rate: _rate, ...rest }: VoiceSettings) => JSON.stringify(rest);

/**
 * iOS n'autorise le son qu'au moment d'un appui. On fait donc jouer un silence tout de suite ;
 * le même élément pourra ensuite lire l'audio, une fois celui-ci prêt.
 */
function unlock(el: HTMLAudioElement, silentUrl: string) {
  el.loop = true;
  el.src = silentUrl;
  el.play().catch(() => {});
}

export interface PrepareResult {
  /** Poèmes absents de la lecture, faute d'audio. */
  missing: number;
  error: string;
}

export class AudioPlayer {
  private state: PlayerState = INITIAL;
  private el: HTMLAudioElement | null = null;
  private silentUrl = '';
  private url = '';
  private items: PlayItem[] = [];
  private segments: Segment[] = [];
  /** Incrémenté à chaque nouvelle demande : une préparation dépassée s'arrête. */
  private gen = 0;
  private ready = false;
  private isQueue = false;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private previewEl: HTMLAudioElement | null = null;
  private previewUrl = '';

  constructor(private onChange: () => void) {}

  getState = () => this.state;
  getItems = () => this.items;
  /** Vrai si l'audio chargé correspond encore aux réglages : « lecture » peut reprendre sans rien préparer. */
  canResume = () => this.ready && this.state.line >= 0;

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.onChange();
  }

  private element(): HTMLAudioElement {
    if (this.el) return this.el;
    const el = new Audio();
    this.el = el;
    this.silentUrl = audioUrl(silence(1));
    el.addEventListener('timeupdate', this.sync);
    // L'écran verrouillé, un appel ou des écouteurs débranchés agissent directement sur l'élément.
    el.addEventListener('play', () => this.ready && this.setPlaying(true));
    el.addEventListener('pause', () => this.ready && !el.ended && this.setPlaying(false));
    el.addEventListener('ended', () => this.ready && this.finish());
    el.addEventListener('error', () => {
      if (this.ready) this.set({ playing: false, error: 'Le fichier audio n’a pas pu être lu.' });
    });
    return el;
  }

  /** À appeler directement dans le gestionnaire d'un appui, avant toute attente. */
  unlock() {
    this.ready = false;
    unlock(this.element(), this.silentUrl);
  }

  /**
   * Prépare l'audio de tous les poèmes, puis lance la lecture. Lève une erreur si aucun n'est disponible.
   * `follow` donne les poèmes à enchaîner ensuite : ajoutés au même fichier, seulement s'ils sont déjà enregistrés.
   */
  async play(items: PlayItem[], start = 0, fromLine?: number, follow?: () => Promise<PlayItem[]>): Promise<PrepareResult | null> {
    this.stopTicker();
    this.unlock();
    const gen = ++this.gen;
    const cancelled = () => this.gen !== gen;
    const first = items[start];
    this.items = items;
    this.isQueue = items.length > 1;
    this.set({
      ...INITIAL,
      poemId: first.poemId,
      title: first.title,
      line: fromLine ?? -1,
      preparing: { done: 0, total: items.length },
      queue: this.isQueue ? { index: start, total: items.length } : null,
      playlistId: first.playlistId,
    });
    this.showMetadata(first);

    const clips: { item: PlayItem; clip: Clip }[] = [];
    let error: unknown = null;
    for (const [i, item] of items.entries()) {
      // Après un échec, on n'insiste pas : seuls les poèmes déjà enregistrés sont ajoutés.
      const clip = await getClip(item.text, item.voice, { cacheOnly: !!error, cancelled }).catch((e) => {
        error = e;
        return null;
      });
      if (cancelled()) return null;
      if (clip) clips.push({ item, clip });
      this.set({ preparing: { done: i + 1, total: items.length } });
    }
    const el = this.element();
    if (!clips.length) {
      el.pause();
      this.set({ preparing: null, queue: null });
      throw error ?? new Error('Ce poème ne contient aucun texte à lire.');
    }

    if (follow) {
      // L'enchaînement est un plus : s'il échoue, le poème demandé est lu quand même.
      const next = await follow().catch((e) => (console.warn('Enchaînement :', e), []));
      for (const item of next) {
        if (cancelled()) return null;
        const clip = await getClip(item.text, item.voice, { cacheOnly: true }).catch(() => null);
        if (clip) clips.push({ item, clip });
      }
      if (cancelled()) return null;
      this.isQueue = clips.length > 1;
      this.set({ chained: this.isQueue, queue: this.isQueue ? { index: 0, total: clips.length } : null });
    }

    const { data, segments } = buildTimeline(clips.map((c) => c.clip));
    this.items = clips.map((c) => c.item);
    this.segments = segments;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = audioUrl(data);
    el.pause();
    el.loop = false;
    el.src = this.url;
    this.ready = true;
    const index = Math.max(0, this.items.findIndex((i) => i.poemId === first.poemId));
    const at = this.timeOf(index, this.items[index].poemId === first.poemId ? fromLine : undefined);
    if (at > 0) await this.seekWhenLoaded(el, at);
    if (cancelled()) return null;
    this.set({ preparing: null });
    this.show(index, fromLine ?? this.segments[index].marks[0]?.[0] ?? 0);
    this.setHandlers();
    this.resume();
    return { missing: Math.max(0, items.length - clips.length), error: error ? (error as Error).message : '' };
  }

  private seekWhenLoaded(el: HTMLAudioElement, at: number) {
    return new Promise<void>((resolve) => {
      const go = () => {
        el.currentTime = at;
        resolve();
      };
      if (el.readyState >= 1) go();
      else {
        el.addEventListener('loadedmetadata', go, { once: true });
        el.addEventListener('error', () => resolve(), { once: true });
        el.load();
      }
    });
  }

  private timeOf(segment: number, line?: number): number {
    const s = this.segments[segment];
    const mark = line != null && s.marks.find(([l]) => l >= line);
    return mark ? mark[1] : s.start;
  }

  resume() {
    const el = this.element();
    this.applyRate();
    el.play().catch((e: Error) => {
      if (e.name === 'AbortError') return;
      this.setPlaying(false);
      this.set({ error: 'Audio prêt : touchez de nouveau Lecture.' });
    });
  }

  private setPlaying(playing: boolean) {
    this.set({ playing, ...(playing ? { error: '' } : {}) });
    this.stopTicker();
    // `timeupdate` n'arrive que 4 fois par seconde : le surlignage serait en retard.
    if (playing) this.ticker = setInterval(this.sync, 100);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }

  private stopTicker() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  private sync = () => {
    if (!this.ready || !this.el || this.el.ended || this.state.line < 0) return;
    const { segment, mark } = locate(this.segments, this.el.currentTime);
    this.show(segment, this.segments[segment].marks[mark]?.[0] ?? 0);
  };

  /** Affiche le poème et le vers donnés comme étant en cours. */
  private show(segment: number, line: number) {
    const item = this.items[segment];
    if (item.poemId === this.state.poemId && line === this.state.line) return;
    const changed = item.poemId !== this.state.poemId;
    this.set({
      poemId: item.poemId,
      title: item.title,
      line,
      queue: this.isQueue ? { index: segment, total: this.items.length } : null,
    });
    if (changed) this.applyRate();
    this.showMetadata(item);
  }

  private current() {
    return Math.max(0, this.items.findIndex((i) => i.poemId === this.state.poemId));
  }

  private applyRate() {
    const el = this.el;
    const item = this.items[this.current()];
    if (!el || !item) return;
    el.preservesPitch = true;
    // Charger un nouveau fichier remet la vitesse à la valeur par défaut : on fixe les deux.
    el.defaultPlaybackRate = item.voice.rate;
    el.playbackRate = item.voice.rate;
  }

  pause() {
    this.gen++;
    this.set({ preparing: null });
    this.el?.pause();
    if (!this.ready) this.set({ playing: false });
  }

  stop() {
    this.pause();
    this.set({ line: -1 });
  }

  private finish() {
    this.setPlaying(false);
    this.set({ line: -1, queue: null });
  }

  close() {
    this.pause();
    this.stopTicker();
    this.ready = false;
    this.items = [];
    this.segments = [];
    if (this.el) {
      this.el.removeAttribute('src');
      this.el.load();
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = '';
    this.set(INITIAL);
    this.clearHandlers();
  }

  private seek(segment: number, line?: number) {
    if (!this.ready || !this.el) return;
    this.el.currentTime = this.timeOf(segment, line);
    this.show(segment, line ?? this.segments[segment].marks[0]?.[0] ?? 0);
  }

  seekLine(line: number) {
    this.seek(this.current(), line);
    if (!this.state.playing) this.resume();
  }

  /** Vers précédent ou suivant, en passant d'un poème à l'autre dans une suite. */
  skip(delta: number) {
    if (!this.ready || !this.el) return;
    const at = locate(this.segments, this.el.currentTime);
    const marks = this.segments[at.segment].marks;
    const target = at.mark + delta;
    if (target >= 0 && target < marks.length) this.seek(at.segment, marks[target][0]);
    else if (this.segments[at.segment + delta]) {
      const next = this.segments[at.segment + delta];
      this.seek(at.segment + delta, delta < 0 ? next.marks[next.marks.length - 1]?.[0] : undefined);
    } else if (delta < 0) this.seek(at.segment);
  }

  /** Poème précédent ou suivant ; pour un poème seul, vers précédent ou suivant. */
  skipPoem(delta: number) {
    if (this.items.length < 2) return this.skip(delta);
    if (!this.ready || !this.el) return;
    const { segment } = locate(this.segments, this.el.currentTime);
    if (delta < 0 && (segment === 0 || this.el.currentTime - this.segments[segment].start > RESTART_AFTER)) this.seek(segment);
    else if (this.segments[segment + delta]) this.seek(segment + delta);
  }

  /** La vitesse change tout de suite ; tout autre réglage demande un nouvel audio, généré à la prochaine lecture. */
  updateVoice(poemId: number, voice: VoiceSettings) {
    const i = this.items.findIndex((x) => x.poemId === poemId);
    if (i < 0) return;
    const before = this.items[i].voice;
    if (JSON.stringify(before) === JSON.stringify(voice)) return;
    this.items = this.items.map((x, k) => (k === i ? { ...x, voice } : x));
    if (soundOf(before) === soundOf(voice)) {
      if (poemId === this.state.poemId) this.applyRate();
      return;
    }
    const wasActive = this.state.playing || !!this.state.preparing;
    this.pause();
    this.setPlaying(false);
    this.ready = false;
    if (wasActive) this.set({ error: 'Réglage modifié : touchez Lecture pour l’appliquer.' });
  }

  setRate(poemId: number, rate: number) {
    const item = this.items.find((x) => x.poemId === poemId);
    if (item && item.voice.rate !== rate) this.updateVoice(poemId, { ...item.voice, rate });
  }

  /** Court extrait pour essayer une voix. */
  async preview(text: string, voice: VoiceSettings) {
    this.pause();
    this.element();
    const el = (this.previewEl ??= new Audio());
    unlock(el, this.silentUrl);
    const gen = this.gen;
    try {
      const clip = await getClip(text, voice);
      if (this.gen !== gen || !clip) return el.pause();
      if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = audioUrl(clip.data);
      el.loop = false;
      el.src = this.previewUrl;
      el.preservesPitch = true;
      el.defaultPlaybackRate = voice.rate;
      el.playbackRate = voice.rate;
      await el.play();
    } catch (e) {
      el.pause();
      throw e;
    }
  }

  /** Annule aussi un extrait encore en préparation. */
  stopPreview() {
    this.gen++;
    this.previewEl?.pause();
  }

  /* ---------------- Écran verrouillé ---------------- */

  private showMetadata(item: PlayItem) {
    if (!('mediaSession' in navigator)) return;
    const meta = navigator.mediaSession.metadata;
    const artist = item.poet || 'À voix haute';
    if (meta?.title === item.title && meta.artist === artist) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist,
      album: 'À voix haute',
      artwork: [{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }

  private setHandlers() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => this.resume());
    ms.setActionHandler('pause', () => this.pause());
    ms.setActionHandler('previoustrack', () => this.skipPoem(-1));
    ms.setActionHandler('nexttrack', () => this.skipPoem(1));
  }

  private clearHandlers() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
    for (const a of ['play', 'pause', 'nexttrack', 'previoustrack'] as const) navigator.mediaSession.setActionHandler(a, null);
  }
}
