import type { TrackAnalysis } from '../audio/dsp';
import { canonical } from './lyricsMatch';
import type { Track } from './types';

export type MoodLabel =
  'chill' | 'focus' | 'energetic' | 'upbeat' | 'melancholic' | 'night' | 'intense';

export interface MoodVector {
  energy: number;

  valence: number;

  intensity: number;

  intimacy: number;

  tempo: number;
}

export interface SongMood {
  primary: MoodLabel;
  secondary?: MoodLabel;
  vector: MoodVector;

  confidence: number;

  themes: string[];
}

export type MoodMomentum = 'rising' | 'steady' | 'winding-down';

export interface ListenerMood {
  primary: MoodLabel;
  vector: MoodVector;
  confidence: number;

  momentum?: MoodMomentum;
}

export interface ListeningSignal {
  trackId: string;

  seconds: number;

  duration?: number;

  completed?: boolean;

  replayed?: boolean;

  at?: number;
}

export function dwellEngagement(seconds: number, duration = 0, completed = false): number {
  const heard = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const len = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const ratio = len > 0 ? clamp(heard / len, 0, 1) : 0;

  // Reaching the end after a seek is not the same as hearing the song.
  const credibleCompletion = completed && (len > 0 ? ratio >= 0.5 : heard >= 30);
  if (credibleCompletion || (len > 0 && ratio >= 0.85) || heard >= 180) return 1.35;
  if (heard >= 25 || (len > 0 && ratio >= 0.35 && heard >= 12)) {
    const progress = len > 0 ? ratio : clamp((heard - 25) / 140, 0, 1);
    return 0.55 + progress * 0.65;
  }
  if (heard >= 12 || (len > 0 && ratio >= 0.2)) {
    return 0.12 + clamp((heard - 12) / 13) * 0.28;
  }

  if (heard >= 1.5) {
    return -(0.42 - (heard / 12) * 0.28);
  }
  return 0;
}

function timeOfDayPrior(now: number): MoodVector {
  const hour = new Date(now).getHours();
  if (hour >= 22 || hour < 5) {
    return { energy: 0.38, valence: 0.4, intensity: 0.36, intimacy: 0.74, tempo: 0.44 };
  }
  if (hour >= 6 && hour < 11) {
    return { energy: 0.56, valence: 0.64, intensity: 0.46, intimacy: 0.48, tempo: 0.54 };
  }
  if (hour >= 11 && hour < 17) {
    return { energy: 0.54, valence: 0.56, intensity: 0.48, intimacy: 0.52, tempo: 0.52 };
  }

  return { energy: 0.58, valence: 0.54, intensity: 0.52, intimacy: 0.54, tempo: 0.54 };
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

interface MoodPreset {
  energy: number;
  valence: number;
  intensity: number;
  intimacy: number;
  tempo: number;
  theme?: string;
}

const GENRE_PROFILES: [RegExp, MoodPreset][] = [
  [
    /\b(?:ambient|drone|new age|meditation|nature sounds|sound bath|dark jazz|sleep|soundscape|dark ambient|field recording|space music)\b/i,
    { energy: 0.14, valence: 0.48, intensity: 0.1, intimacy: 0.94, tempo: 0.2, theme: 'calm' },
  ],
  [
    /\b(?:lo[ -]?fi|chillhop|chillout|chill|downtempo|psychill|vapor soul|balearic|trip[ -]?hop|lounge|illbient)\b/i,
    { energy: 0.28, valence: 0.52, intensity: 0.22, intimacy: 0.82, tempo: 0.3, theme: 'calm' },
  ],
  [
    /\b(?:classical|clasica|piano|baroque|barroco|chamber|orchestral|instrumental|soundtrack|score|neoclassical|minimalism)\b/i,
    {
      energy: 0.3,
      valence: 0.48,
      intensity: 0.25,
      intimacy: 0.86,
      tempo: 0.35,
      theme: 'instrumental',
    },
  ],
  [
    /\b(?:jazz|bossa|swing|smooth jazz|bebop|cool jazz|hard bop|gypsy jazz)\b/i,
    { energy: 0.4, valence: 0.62, intensity: 0.3, intimacy: 0.72, tempo: 0.42, theme: 'calm' },
  ],
  [
    /\b(?:acoustic|acustica|folk|singer[ -]?songwriter|americana|unplugged|trova|cantautor|bluegrass|celtic|tradicional|indie folk|alt[ -]?country|country|sierreño|sirr?eno|sertanejo)\b/i,
    {
      energy: 0.34,
      valence: 0.46,
      intensity: 0.26,
      intimacy: 0.78,
      tempo: 0.38,
      theme: 'reflection',
    },
  ],
  [
    /\b(?:ballad|balada|bolero|blues|sad|slowcore|shoegaze|dream ?pop|emo|goth|fado|sadcore|post[ -]?rock|dream ?folk)\b/i,
    {
      energy: 0.32,
      valence: 0.24,
      intensity: 0.32,
      intimacy: 0.76,
      tempo: 0.32,
      theme: 'reflection',
    },
  ],
  [
    /\b(?:soul|r[ &]+b|rnb|neo[ -]?soul|motown|rhythm and blues|quiet storm)\b/i,
    { energy: 0.48, valence: 0.54, intensity: 0.4, intimacy: 0.65, tempo: 0.44, theme: 'romance' },
  ],
  [
    /\b(?:synthwave|retrowave|vaporwave|darkwave|cyberpunk|outrun|nightcore)\b/i,
    { energy: 0.68, valence: 0.44, intensity: 0.62, intimacy: 0.62, tempo: 0.66, theme: 'night' },
  ],
  [
    /\b(?:phonk|drift phonk|uk garage|2[ -]?step|jersey club|bass house|future bass|brazilian funk|baile funk|funk brasileiro)\b/i,
    { energy: 0.86, valence: 0.48, intensity: 0.84, intimacy: 0.32, tempo: 0.78, theme: 'energy' },
  ],
  [
    /\b(?:indie|alternative|alt[ -]?rock|britpop|post[ -]?punk|new wave)\b/i,
    { energy: 0.58, valence: 0.48, intensity: 0.54, intimacy: 0.48, tempo: 0.56 },
  ],
  [
    /\b(?:pop|synth[ -]?pop|electropop|k[ -]?pop|j[ -]?pop|dance[ -]?pop|disco|funk|nu[ -]?disco|city pop|dancehall pop)\b/i,
    { energy: 0.76, valence: 0.8, intensity: 0.62, intimacy: 0.24, tempo: 0.66, theme: 'dance' },
  ],
  [
    /\b(?:reggaeton|latin|salsa|bachata|merengue|cumbia|afrobeat|afrobeats|dancehall|tropical|reggae|perreo|dembow|afropop|amapiano|soca|afro house|gqom|highlife|zouk|kompa|kuduro|kwaito|kizomba|vallenato|samba|son cubano)\b/i,
    { energy: 0.78, valence: 0.82, intensity: 0.68, intimacy: 0.22, tempo: 0.62, theme: 'dance' },
  ],
  [
    /\b(?:flamenco|rumba|copla|tango|mariachi|ranchera|corrido|corridos|regional mexicano|bossa nova|sevillanas|norteno|nortena|tejano|huapango|fandango)\b/i,
    {
      energy: 0.54,
      valence: 0.56,
      intensity: 0.5,
      intimacy: 0.64,
      tempo: 0.5,
      theme: 'romance',
    },
  ],
  [
    /\b(?:post[ -]?rock|math rock|ambient pop|bedroom pop|indie folk|chamber pop)\b/i,
    {
      energy: 0.42,
      valence: 0.44,
      intensity: 0.36,
      intimacy: 0.76,
      tempo: 0.44,
      theme: 'reflection',
    },
  ],
  [
    /\b(?:house|deep house|tech house|edm|electronic|electro|trance|progressive|club|eurodance)\b/i,
    { energy: 0.84, valence: 0.68, intensity: 0.78, intimacy: 0.3, tempo: 0.76, theme: 'energy' },
  ],
  [
    /\b(?:techno|dubstep|drum[ &]+bass|dnb|jungle|hardstyle|breakbeat|industrial|rave|hyperpop|gabber|hardtechno|hardcore techno|speedcore|footwork|breakcore|acid techno|psytrance|goa trance|uptempo)\b/i,
    { energy: 0.92, valence: 0.45, intensity: 0.92, intimacy: 0.35, tempo: 0.88, theme: 'energy' },
  ],
  [
    /\b(?:hip[ -]?hop|rap|trap|drill|boom ?bap|urbano|grime|cloud rap|rap latino|rage rap|uk drill|pluggnb|boom bap)\b/i,
    { energy: 0.7, valence: 0.48, intensity: 0.74, intimacy: 0.36, tempo: 0.54, theme: 'energy' },
  ],
  [
    /\b(?:rock|classic rock|hard rock|garage|grunge|skate)\b/i,
    { energy: 0.76, valence: 0.52, intensity: 0.78, intimacy: 0.28, tempo: 0.66, theme: 'energy' },
  ],
  [
    /\b(?:metal|heavy metal|death metal|thrash|metalcore|punk|hardcore|screamo|nu[ -]?metal|black metal|deathcore|grindcore)\b/i,
    { energy: 0.94, valence: 0.28, intensity: 0.96, intimacy: 0.22, tempo: 0.84, theme: 'intense' },
  ],
];

interface LexicalCue {
  theme: string;
  pattern: RegExp;
  delta: Partial<MoodVector>;
}

const LEXICAL_CUES: LexicalCue[] = [
  {
    theme: 'night',
    pattern:
      /\b(?:night|midnight|moon|moonlight|stars|neon|shadow|shadows|dark|darkness|3am|2am|afterhours|nocturne|insomnia|noche|medianoche|luna|estrellas|sombra|sombras|oscuro|madrugada|desvelo|neblina)\b/i,
    delta: { energy: -0.06, valence: -0.1, intimacy: 0.24 },
  },
  {
    theme: 'reflection',
    pattern:
      /\b(?:sad|tears|cry|crying|alone|lonely|broken|heartbreak|goodbye|miss you|sorry|pain|hurt|hollow|fading|ghost|rain|grey|autumn|winter|triste|lagrimas|llorar|solo|sola|soledad|roto|rota|adios|dolor|lluvia|nostalgia|olvido|ausencia|desamor|otono|invierno|recuerdos)\b/i,
    delta: { energy: -0.14, valence: -0.28, intensity: -0.1, intimacy: 0.2 },
  },
  {
    theme: 'calm',
    pattern:
      /\b(?:calm|quiet|sleep|dream|dreaming|soft|breeze|ocean|waves|sea|sunset|sunrise|peace|gentle|slow|float|lullaby|forest|morning|calma|sueno|suenos|brisa|mar|olas|paz|suave|lento|atardecer|amanecer|silencio|bosque)\b/i,
    delta: { energy: -0.22, valence: 0.08, intensity: -0.22, intimacy: 0.24, tempo: -0.14 },
  },
  {
    theme: 'dance',
    pattern:
      /\b(?:dance|dancing|party|groove|disco|club|summer|sunshine|happy|smile|celebrate|weekend|euphoria|freedom|fiesta|bailar|baile|ritmo|verano|sol|feliz|alegria|sonreir|sabado|euforia|libertad|vibra)\b/i,
    delta: { energy: 0.2, valence: 0.26, intensity: 0.12, intimacy: -0.2, tempo: 0.14 },
  },
  {
    theme: 'romance',
    pattern:
      /\b(?:love|heart|kiss|hold me|baby|darling|forever|sweet|desire|amor|corazon|beso|besos|querer|contigo|siempre|carino|pasion|abrazo)\b/i,
    delta: { valence: 0.12, intimacy: 0.14 },
  },
  {
    theme: 'energy',
    pattern:
      /\b(?:fire|run|running|fast|wild|power|electric|thunder|storm|fight|rise|unstoppable|rush|velocity|turbo|adrenaline|fuego|correr|fuerza|poder|tormenta|rayo|lucha|velocidad|energia)\b/i,
    delta: { energy: 0.24, intensity: 0.24, intimacy: -0.16, tempo: 0.16 },
  },
  {
    theme: 'instrumental',
    pattern:
      /\b(?:instrumental|acoustic|piano|prelude|etude|sonata|interlude|overture|reprise|ambient|study|focus|acustico|acustica|estudio|concierto|instrumental)\b/i,
    delta: { energy: -0.14, intensity: -0.16, intimacy: 0.28 },
  },
];

const MOOD_CENTROIDS: Record<MoodLabel, MoodVector> = {
  chill: { energy: 0.26, valence: 0.56, intensity: 0.22, intimacy: 0.78, tempo: 0.32 },
  focus: { energy: 0.28, valence: 0.5, intensity: 0.2, intimacy: 0.9, tempo: 0.38 },
  melancholic: { energy: 0.3, valence: 0.2, intensity: 0.3, intimacy: 0.74, tempo: 0.34 },
  night: { energy: 0.54, valence: 0.36, intensity: 0.5, intimacy: 0.72, tempo: 0.55 },
  upbeat: { energy: 0.74, valence: 0.84, intensity: 0.6, intimacy: 0.24, tempo: 0.66 },
  energetic: { energy: 0.84, valence: 0.62, intensity: 0.78, intimacy: 0.26, tempo: 0.76 },
  intense: { energy: 0.92, valence: 0.26, intensity: 0.94, intimacy: 0.24, tempo: 0.82 },
};

const MOOD_LABELS: MoodLabel[] = [
  'chill',
  'focus',
  'melancholic',
  'night',
  'upbeat',
  'energetic',
  'intense',
];

function extractLyricsSample(track: Track): string {
  const lyrics = track.lyrics;
  if (!lyrics) return '';
  if (lyrics.lines?.length)
    return lyrics.lines
      .slice(0, 60)
      .map((line) => line.text)
      .join(' ')
      .slice(0, 2400);
  if (lyrics.raw) return lyrics.raw.slice(0, 2400);
  return '';
}

function moodDistance(a: MoodVector, b: MoodVector): number {
  const de = (a.energy - b.energy) * 1.25;
  const dv = (a.valence - b.valence) * 1.15;
  const di = (a.intensity - b.intensity) * 1.0;
  const dn = (a.intimacy - b.intimacy) * 0.95;
  const dt = (a.tempo - b.tempo) * 0.85;
  return Math.sqrt(de * de + dv * dv + di * di + dn * dn + dt * dt);
}

export function moodSimilarity(a: MoodVector, b: MoodVector): number {
  const maxDist = 2.347;
  return clamp(1 - moodDistance(a, b) / maxDist, 0, 1);
}

function classifyVector(vector: MoodVector): { primary: MoodLabel; secondary?: MoodLabel } {
  const ranked = MOOD_LABELS.map((label) => ({
    label,
    distance: moodDistance(vector, MOOD_CENTROIDS[label]),
  })).sort((a, b) => a.distance - b.distance);
  const primary = ranked[0].label;
  const second = ranked[1];
  return {
    primary,
    ...(second && second.distance - ranked[0].distance < 0.28 ? { secondary: second.label } : {}),
  };
}

export function analyzeSongMood(track: Track, analysis?: TrackAnalysis): SongMood {
  let energySum = 0.5 * 0.35;
  let valenceSum = 0.5 * 0.35;
  let intensitySum = 0.5 * 0.35;
  let intimacySum = 0.5 * 0.35;
  let tempoSum = 0.5 * 0.35;
  let totalWeight = 0.35;
  let evidence = 0;
  const themes = new Set<string>();

  const blend = (partial: Partial<MoodVector>, weight: number) => {
    if (weight <= 0) return;
    energySum += (partial.energy ?? 0.5) * weight;
    valenceSum += (partial.valence ?? 0.5) * weight;
    intensitySum += (partial.intensity ?? 0.5) * weight;
    intimacySum += (partial.intimacy ?? 0.5) * weight;
    tempoSum += (partial.tempo ?? 0.5) * weight;
    totalWeight += weight;
    evidence += weight;
  };

  if (track.genres?.length) {
    let matched = 0;
    for (const rawGenre of track.genres) {
      const genre = canonical(rawGenre);
      if (!genre) continue;
      for (const [pattern, preset] of GENRE_PROFILES) {
        if (pattern.test(genre)) {
          blend(preset, 1.35);
          if (preset.theme) themes.add(preset.theme);
          matched++;
          break;
        }
      }
    }
    if (matched > 0) evidence += 0.2;
  }

  if (analysis) {
    const hasBpm = analysis.beats.confidence >= 0.3 && analysis.beats.bpm >= 50;
    const tempoNorm = hasBpm ? clamp((analysis.beats.bpm - 60) / 115) : 0.5;

    const bodies = analysis.segments.filter((s) => s.kind === 'body' || s.kind === 'build');
    const meanBody = bodies.length
      ? bodies.reduce((s, seg) => s + seg.level, 0) / bodies.length
      : 0.5;
    const peakNorm = clamp(analysis.peak * 1.45);
    const bass = analysis.profile.bass;
    const highs = analysis.profile.mid + analysis.profile.high;
    const audible = Math.max(1, analysis.trimmed.end - analysis.trimmed.start);
    const vocalSeconds = analysis.vocals.reduce((s, v) => s + Math.max(0, v.end - v.start), 0);
    const vocalDensity = clamp(vocalSeconds / audible);

    const dspEnergy = clamp(meanBody * 0.45 + peakNorm * 0.3 + tempoNorm * 0.25);
    const dspIntensity = clamp(bass * 0.95 + peakNorm * 0.4 + (hasBpm ? tempoNorm * 0.25 : 0.1));

    const keyConf = analysis.key?.confidence ?? 0;
    const keyValenceShift =
      analysis.key && keyConf >= 0.22
        ? (analysis.key.mode === 'major' ? 0.12 : -0.14) * clamp(keyConf * 1.4)
        : 0;
    const keyIntimacyShift =
      analysis.key && analysis.key.mode === 'minor' && keyConf >= 0.22
        ? 0.08 * clamp(keyConf * 1.4)
        : 0;

    const segLevels = analysis.segments.map((s) => s.level);
    const dynamicRange =
      segLevels.length >= 2 ? Math.max(...segLevels) - Math.min(...segLevels) : 0;
    const dspValence = clamp(
      0.32 +
        highs * 0.65 +
        (tempoNorm - 0.5) * 0.22 -
        Math.max(0, bass - 0.5) * 0.2 +
        keyValenceShift,
    );
    const dspIntimacy = clamp(
      1 -
        dspEnergy * 0.55 -
        vocalDensity * 0.35 +
        keyIntimacyShift +
        (dynamicRange > 0.45 ? 0.07 : 0),
    );

    if (vocalDensity < 0.12 && audible > 30) themes.add('instrumental');
    if (dspEnergy > 0.72 && bass > 0.35) themes.add('energy');
    if (dspEnergy < 0.35 && tempoNorm < 0.4) themes.add('calm');

    blend(
      {
        energy: dspEnergy,
        valence: dspValence,
        intensity: dspIntensity,
        intimacy: dspIntimacy,
        tempo: tempoNorm,
      },
      1.85,
    );
  }

  const metaText = `${track.title ?? ''} ${track.album ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '');
  const lyricsText = extractLyricsSample(track)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '');

  const delta: MoodVector = { energy: 0, valence: 0, intensity: 0, intimacy: 0, tempo: 0 };
  let lexicalHits = 0;

  for (const cue of LEXICAL_CUES) {
    const metaHit = cue.pattern.test(metaText);
    const lyricMatches = lyricsText
      ? (lyricsText.match(new RegExp(cue.pattern.source, 'gi'))?.length ?? 0)
      : 0;
    if (!metaHit && lyricMatches === 0) continue;
    themes.add(cue.theme);
    const strength = Math.min(1.6, (metaHit ? 0.85 : 0) + Math.min(0.85, lyricMatches * 0.22));
    delta.energy += (cue.delta.energy ?? 0) * strength;
    delta.valence += (cue.delta.valence ?? 0) * strength;
    delta.intensity += (cue.delta.intensity ?? 0) * strength;
    delta.intimacy += (cue.delta.intimacy ?? 0) * strength;
    delta.tempo += (cue.delta.tempo ?? 0) * strength;
    lexicalHits++;
  }

  if (track.duration > 390) {
    delta.intimacy += 0.06;
    delta.energy -= 0.04;
  } else if (track.duration > 0 && track.duration < 150) {
    delta.energy += 0.04;
  }

  const vector: MoodVector = {
    energy: clamp(energySum / totalWeight + clamp(delta.energy, -0.35, 0.35)),
    valence: clamp(valenceSum / totalWeight + clamp(delta.valence, -0.35, 0.35)),
    intensity: clamp(intensitySum / totalWeight + clamp(delta.intensity, -0.35, 0.35)),
    intimacy: clamp(intimacySum / totalWeight + clamp(delta.intimacy, -0.35, 0.35)),
    tempo: clamp(tempoSum / totalWeight + clamp(delta.tempo, -0.25, 0.25)),
  };

  const { primary, secondary } = classifyVector(vector);
  const confidence = clamp((evidence + lexicalHits * 0.45) / 3.2, 0.1, 1);

  return {
    primary,
    ...(secondary ? { secondary } : {}),
    vector,
    confidence: Math.round(confidence * 100) / 100,
    themes: [...themes],
  };
}

function personalCircadianPrior(
  byId: Map<string, Track>,
  signals: ListeningSignal[] | undefined,
  now: number,
  analysisLookup?: (track: Track) => TrackAnalysis | undefined,
): MoodVector {
  const fallback = timeOfDayPrior(now);
  if (!signals || signals.length < 3) return fallback;
  const targetHour = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  let energy = 0;
  let valence = 0;
  let intensity = 0;
  let intimacy = 0;
  let tempo = 0;
  let weight = 0;
  for (const sig of signals) {
    if (!sig.at) continue;

    if (now - sig.at < 4 * 3_600_000) continue;
    const track = byId.get(sig.trackId);
    if (!track) continue;
    const engagement = dwellEngagement(sig.seconds, sig.duration ?? track.duration, sig.completed);
    if (engagement < 0.5) continue;
    const sigDate = new Date(sig.at);
    const sigHour = sigDate.getHours() + sigDate.getMinutes() / 60;
    const rawDiff = Math.abs(targetHour - sigHour);
    const circDiff = Math.min(rawDiff, 24 - rawDiff);
    if (circDiff > 2.5) continue;
    const mood = analyzeSongMood(track, analysisLookup?.(track));
    const w = engagement * (1 - circDiff / 3.2) * (0.5 + 0.5 * mood.confidence);
    energy += mood.vector.energy * w;
    valence += mood.vector.valence * w;
    intensity += mood.vector.intensity * w;
    intimacy += mood.vector.intimacy * w;
    tempo += mood.vector.tempo * w;
    weight += w;
  }
  if (weight < 0.6) return fallback;
  const blend = clamp(weight / 3.0, 0.25, 0.85);
  return {
    energy: fallback.energy * (1 - blend) + (energy / weight) * blend,
    valence: fallback.valence * (1 - blend) + (valence / weight) * blend,
    intensity: fallback.intensity * (1 - blend) + (intensity / weight) * blend,
    intimacy: fallback.intimacy * (1 - blend) + (intimacy / weight) * blend,
    tempo: fallback.tempo * (1 - blend) + (tempo / weight) * blend,
  };
}

export function inferListeningMood(
  tracks: Track[],
  recentIds: string[],
  current?: Track,
  analysisLookup?: (track: Track) => TrackAnalysis | undefined,
  signals?: ListeningSignal[],
  now = Date.now(),
): ListenerMood | undefined {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const positiveItems: { track: Track; weight: number; mood: SongMood; order: number }[] = [];
  const negativeItems: { track: Track; weight: number; mood: SongMood }[] = [];
  let consecutiveSkips = 0;

  if (signals && signals.length > 0) {
    const recentSignals = signals.slice(-14).reverse();
    const recencyWeights = [
      2.2, 1.62, 1.25, 0.96, 0.76, 0.6, 0.48, 0.38, 0.3, 0.23, 0.18, 0.14, 0.11, 0.09,
    ];
    const playCounts = new Map<string, number>();
    const artistLocks = new Map<string, number>();

    for (let i = 0; i < recentSignals.length; i++) {
      const sig = recentSignals[i];
      const track = byId.get(sig.trackId) ?? (current?.id === sig.trackId ? current : undefined);
      if (!track) continue;
      const engagement = dwellEngagement(
        sig.seconds,
        sig.duration ?? track.duration,
        sig.completed,
      );
      if (Math.abs(engagement) < 0.01) continue;
      const ageHours = sig.at ? Math.max(0, (now - sig.at) / 3_600_000) : 0;
      const ageDecay = ageHours > 0 ? Math.exp(-ageHours / 18) : 1;
      const base = (recencyWeights[i] ?? 0.09) * (0.25 + 0.75 * ageDecay);
      const mood = analyzeSongMood(track, analysisLookup?.(track));

      if (engagement > 0) {
        const seen = playCounts.get(track.id) ?? 0;
        playCounts.set(track.id, seen + 1);
        const artistKey = canonical(track.artist);
        const artistCount = artistKey ? (artistLocks.get(artistKey) ?? 0) + 1 : 0;
        if (artistKey) artistLocks.set(artistKey, artistCount);

        const replayBoost = sig.replayed ? 1.28 : 1;
        const artistBoost = artistCount >= 2 ? 1.14 : 1;
        const repeatFactor = seen === 0 ? 1 : sig.replayed ? 0.82 : 0.55;
        positiveItems.push({
          track,
          mood,
          order: i,
          weight: base * engagement * repeatFactor * replayBoost * artistBoost,
        });
      } else {
        if (positiveItems.length === 0) consecutiveSkips++;
        negativeItems.push({ track, mood, weight: base * Math.abs(engagement) });
      }
    }
  }

  if (positiveItems.length === 0) {
    const seen = new Set<string>();
    if (current) {
      positiveItems.push({
        track: current,
        mood: analyzeSongMood(current, analysisLookup?.(current)),
        order: 0,
        weight: 1.8,
      });
      seen.add(current.id);
    }

    const skipped = new Set(negativeItems.map((item) => item.track.id));
    const weights = [1.4, 1.0, 0.72, 0.52, 0.38, 0.26];
    let idx = 0;
    for (let i = recentIds.length - 1; i >= 0 && idx < weights.length; i--) {
      const id = recentIds[i];
      if (seen.has(id) || skipped.has(id)) continue;
      const track = byId.get(id);
      if (!track) continue;
      seen.add(id);
      positiveItems.push({
        track,
        mood: analyzeSongMood(track, analysisLookup?.(track)),
        order: idx + 1,
        weight: weights[idx++],
      });
    }
  } else if (current && !signals?.some((s) => s.trackId === current.id)) {
    positiveItems.push({
      track: current,
      mood: analyzeSongMood(current, analysisLookup?.(current)),
      order: 0,
      weight: 0.45,
    });
  }

  if (!positiveItems.length) return undefined;

  const prior = personalCircadianPrior(byId, signals, now, analysisLookup);
  const priorWeight = 0.28;
  let energy = prior.energy * priorWeight;
  let valence = prior.valence * priorWeight;
  let intensity = prior.intensity * priorWeight;
  let intimacy = prior.intimacy * priorWeight;
  let tempo = prior.tempo * priorWeight;
  let weightTotal = priorWeight;
  let confSum = 0;
  let evidenceWeight = 0;

  for (const item of positiveItems) {
    const pivotScale = consecutiveSkips >= 2 && item.order >= 1 ? 0.65 : 1;
    const effective = item.weight * pivotScale * (0.45 + 0.55 * item.mood.confidence);
    energy += item.mood.vector.energy * effective;
    valence += item.mood.vector.valence * effective;
    intensity += item.mood.vector.intensity * effective;
    intimacy += item.mood.vector.intimacy * effective;
    tempo += item.mood.vector.tempo * effective;
    weightTotal += effective;
    confSum += item.mood.confidence * item.weight;
    evidenceWeight += item.weight;
  }

  if (weightTotal <= 0) return undefined;

  let vecEnergy = energy / weightTotal;
  let vecValence = valence / weightTotal;
  let vecIntensity = intensity / weightTotal;
  let vecIntimacy = intimacy / weightTotal;
  let vecTempo = tempo / weightTotal;

  let momentum: MoodMomentum = 'steady';
  if (positiveItems.length >= 4) {
    const ordered = [...positiveItems].sort((a, b) => a.order - b.order);
    const newest = ordered.slice(0, 2);
    const earlier = ordered.slice(2, 5);
    const avg = (list: typeof positiveItems, pick: (m: MoodVector) => number) =>
      list.reduce((s, item) => s + pick(item.mood.vector), 0) / list.length;
    const energyDelta = avg(newest, (m) => m.energy) - avg(earlier, (m) => m.energy);
    const tempoDelta = avg(newest, (m) => m.tempo) - avg(earlier, (m) => m.tempo);
    const arc = energyDelta * 0.65 + tempoDelta * 0.35;
    if (arc > 0.14) {
      momentum = 'rising';
      vecEnergy += 0.06;
      vecTempo += 0.05;
    } else if (arc < -0.14) {
      momentum = 'winding-down';
      vecEnergy -= 0.06;
      vecTempo -= 0.05;
      vecIntimacy += 0.05;
    }
  }

  const skipCap = consecutiveSkips >= 2 ? 0.34 : 0.22;
  const skipGain = consecutiveSkips >= 2 ? 0.32 : 0.24;
  const skipWeights = negativeItems.map(
    (item) => item.weight * skipGain * (0.4 + 0.6 * item.mood.confidence),
  );
  const totalPush = skipWeights.reduce((sum, value) => sum + value, 0);

  if (totalPush > 0) {
    const push = Math.min(skipCap, totalPush);
    const skippedMean = (pick: (v: MoodVector) => number) =>
      negativeItems.reduce(
        (sum, item, index) => sum + pick(item.mood.vector) * skipWeights[index],
        0,
      ) / totalPush;
    vecEnergy += (vecEnergy - skippedMean((v) => v.energy)) * push;
    vecValence += (vecValence - skippedMean((v) => v.valence)) * push;
    vecIntensity += (vecIntensity - skippedMean((v) => v.intensity)) * push;
    vecIntimacy += (vecIntimacy - skippedMean((v) => v.intimacy)) * push;
    vecTempo += (vecTempo - skippedMean((v) => v.tempo)) * push;
  }

  const vector: MoodVector = {
    energy: clamp(vecEnergy),
    valence: clamp(vecValence),
    intensity: clamp(vecIntensity),
    intimacy: clamp(vecIntimacy),
    tempo: clamp(vecTempo),
  };
  const { primary } = classifyVector(vector);
  const avgConfidence = evidenceWeight > 0 ? confSum / evidenceWeight : 0.25;
  const volumeBoost = clamp(evidenceWeight / 2.2, 0.35, 1);
  return {
    primary,
    vector,
    confidence: Math.round(clamp(avgConfidence * volumeBoost, 0.1, 1) * 100) / 100,
    momentum,
  };
}

export const MOOD_DISPLAY: Record<MoodLabel, string> = {
  chill: 'Chill',
  focus: 'Focus',
  melancholic: 'Melancholic',
  night: 'Late Night',
  upbeat: 'Upbeat',
  energetic: 'Energetic',
  intense: 'Intense',
};
