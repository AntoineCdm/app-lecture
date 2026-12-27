/** « Lire à la suite » : confirmation du coût, puis lecture de plusieurs poèmes. */
import { AZURE_FREE_CHARS, db, getAzureConfig, getAzureUsage, getDefaultVoice, resolveVoice, type Poem } from './db';
import { pendingCost } from './azure';
import { hiddenVoices } from './hiddenVoices';
import { go, toast } from './hooks';
import { player } from './player';
import { toAzure } from './ssml';

/** Limite d'une suite : au-delà, la préparation serait longue et le fichier audio trop lourd. */
export const QUEUE_LIMIT = 50;

const fmt = (n: number) => n.toLocaleString('fr-FR');

/** À appeler directement depuis un appui (iOS n'autorise le son qu'à ce moment-là). */
export async function startQueue(all: Poem[]) {
  player.prepareQueue();
  const poems = all.slice(0, QUEUE_LIMIT);
  const [config, global, poets] = await Promise.all([getAzureConfig(), getDefaultVoice(), db.poets.bulkGet(poems.map((p) => p.poetId))]);
  const items = poems.map((p, i) => ({
    poemId: p.id!,
    title: p.title,
    poet: poets[i]?.name,
    text: p.text,
    voice: toAzure(resolveVoice(p, poets[i], global).voice, global, hiddenVoices()),
  }));

  const cost = await pendingCost(items);
  if (cost.poems && !config) {
    player.close();
    toast('La lecture à la suite demande une clé Azure.', { label: 'Réglages', run: () => go('/reglages/azure') }, 8000);
    return;
  }
  const lines: string[] = [];
  if (all.length > poems.length) lines.push(`Seuls les ${QUEUE_LIMIT} premiers poèmes sur ${all.length} seront lus.`);
  if (cost.poems) {
    const used = await getAzureUsage();
    lines.push(
      `${cost.poems} poème${cost.poems > 1 ? 's' : ''} à générer, soit ${fmt(cost.chars)} caractères Azure.`,
      `Déjà ${fmt(used)} envoyés ce mois-ci. En S0, chaque caractère est facturé.`,
    );
    if (used + cost.chars > AZURE_FREE_CHARS) lines.push(`Attention : cela dépasse les ${fmt(AZURE_FREE_CHARS)} caractères de l’offre gratuite F0.`);
  }
  if (lines.length && !window.confirm(`${lines.join('\n')}\n\nContinuer ?`)) {
    player.close();
    return;
  }
  await player.playQueue(items);
}
