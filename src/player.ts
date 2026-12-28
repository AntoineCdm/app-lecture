/**
 * Lecteur utilisé par les écrans. Il choisit le moteur selon la voix : audio Azure (`audioPlayer.ts`),
 * qui continue écran éteint, ou synthèse de Safari (`speech.ts`), qui sert aussi de secours.
 */
import { useSyncExternalStore } from 'react';
import { AudioPlayer, type PrepareResult } from './audioPlayer';
import { downloadedAfter } from './downloads';
import { getDefaultVoice, type VoiceSettings } from './db';
import { hiddenVoices } from './hiddenVoices';
import { toast } from './hooks';
import { INITIAL, SpeechPlayer, type PlayItem, type PlayerState } from './speech';
import { isAzureVoice, toAzure } from './ssml';

class Player {
  private listeners = new Set<() => void>();
  private speech = new SpeechPlayer(() => this.engine === this.speech && this.emit());
  private audio = new AudioPlayer(() => this.engine === this.audio && this.emit());
  private engine: SpeechPlayer | AudioPlayer = this.speech;
  /** Réglage Azure de repli de la suite en cours, pour les poèmes réglés sur une voix iOS. */
  private queueVoice: VoiceSettings | null = null;

  private emit() {
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getState = (): PlayerState => this.engine.getState();

  private use(engine: SpeechPlayer | AudioPlayer) {
    this.audio.stopPreview();
    if (this.engine !== engine) {
      const old = this.engine;
      this.engine = engine;
      old.close();
    }
  }

  /** Voix réellement utilisée : dans une suite, toujours une voix Azure. */
  private effective(voice: VoiceSettings) {
    return this.queueVoice ? toAzure(voice, this.queueVoice, hiddenVoices()) : voice;
  }

  private inQueue(poemId: number) {
    return !!this.queueVoice && this.engine === this.audio && this.getState().queue != null && this.getState().poemId === poemId;
  }

  /** Lance (ou reprend) la lecture d'un poème, éventuellement à partir d'un vers. */
  play(item: PlayItem, fromLine?: number) {
    const state = this.getState();
    const same = state.poemId === item.poemId;
    const line = fromLine ?? (same && state.line >= 0 ? state.line : undefined);

    if (this.inQueue(item.poemId)) {
      if (this.audio.canResume()) return line == null || fromLine == null ? this.audio.resume() : this.audio.seekLine(line);
      const items = this.audio.getItems();
      return this.playAudio(items, items.findIndex((i) => i.poemId === item.poemId), line);
    }

    this.queueVoice = null;
    if (!isAzureVoice(item.voice)) {
      this.use(this.speech);
      return this.speech.play(item, line);
    }
    if (this.engine === this.audio && same) {
      this.audio.updateVoice(item.poemId, item.voice);
      if (this.audio.canResume()) return fromLine == null ? this.audio.resume() : this.audio.seekLine(fromLine);
    }
    this.playAudio([item], 0, line);
  }

  private playAudio(items: PlayItem[], start: number, line?: number) {
    this.use(this.audio);
    const [first] = items;
    // Un poème lu seul est suivi des poèmes déjà téléchargés.
    const follow = items.length === 1 && !this.queueVoice && !first.alone ? () => downloadedAfter(first.poemId, first.playlistId) : undefined;
    this.audio.play(items, start, line, follow).then(
      (r) => this.report(r),
      (e: Error) => {
        if (this.engine !== this.audio) return;
        if (items.length > 1) {
          this.audio.close();
          toast(e.message, undefined, 8000);
          return;
        }
        toast(`${e.message} Lecture avec la voix de l’iPhone.`, undefined, 8000);
        this.use(this.speech);
        this.speech.play(items[start], line);
      },
    );
  }

  private report(r: PrepareResult | null) {
    if (r?.missing && r.error) toast(`${r.missing} poème${r.missing > 1 ? 's' : ''} sans audio. ${r.error}`, undefined, 8000);
  }

  /** À appeler dès l'appui, si une attente ou une question précède `playQueue`. */
  prepareQueue() {
    this.use(this.audio);
    this.audio.close();
    this.audio.unlock();
  }

  /** Lit plusieurs poèmes à la suite. Les voix iOS ne fonctionnant pas écran éteint, elles sont remplacées. */
  async playQueue(items: PlayItem[]) {
    this.queueVoice = await getDefaultVoice();
    this.playAudio(
      items.map((i) => ({ ...i, voice: this.effective(i.voice) })),
      0,
    );
  }

  pause() {
    this.engine.pause();
  }

  toggle(item: PlayItem) {
    const state = this.getState();
    if ((state.playing || state.preparing) && state.poemId === item.poemId) this.pause();
    else this.play(item);
  }

  stop() {
    this.engine.stop();
  }

  close() {
    this.queueVoice = null;
    this.engine.close();
  }

  skip(delta: number) {
    this.engine.skip(delta);
  }

  /** Applique un nouveau réglage au poème en cours. */
  updateVoice(poemId: number, voice: VoiceSettings) {
    const v = this.inQueue(poemId) ? this.effective(voice) : voice;
    if (this.getState().poemId !== poemId) return;
    if (isAzureVoice(v) !== (this.engine === this.audio)) {
      // Changement de moteur : on s'arrête sur le vers en cours, la prochaine lecture utilisera la nouvelle voix.
      if (this.getState().playing || this.getState().preparing) this.pause();
      return;
    }
    this.engine.updateVoice(poemId, v);
  }

  /** Change seulement la vitesse, sans jamais interrompre la lecture. */
  setRate(poemId: number, rate: number) {
    if (this.engine === this.audio) this.audio.setRate(poemId, rate);
  }

  /** Lit un court extrait pour essayer une voix. */
  preview(text: string, voice: VoiceSettings) {
    this.pause();
    if (isAzureVoice(voice)) {
      this.speech.pause();
      this.audio.preview(text, voice).catch((e: Error) => toast(e.message, undefined, 6000));
    } else {
      this.audio.stopPreview();
      this.speech.preview(text, voice);
    }
  }
}

export const player = new Player();

export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, player.getState, () => INITIAL);
}
