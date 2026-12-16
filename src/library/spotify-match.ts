/**
 * Match Spotify songs (metadata only) to the user's own local files. Pure and unit-tested.
 * Correct beats greedy: a version mismatch (remix, live, extended…), a different artist or a clearly different
 * length gives no match rather than a wrong one.
 */
import type { TrackRecord } from './db';

export interface SpotifySong {
  id: string;
  name: string;
  artists: string[];
  durationMs: number;
  /** open.spotify.com link (attribution: shown next to Spotify metadata) */
  url: string;
}

export interface LocalMatch {
  id: string;
  /** 0…1 */
  confidence: number;
}

/** Bracket / dash parts that do not change which recording it is. */
const NOISE_WORDS = new Set(
  'remaster remastered digital digitally version edition deluxe official music video audio lyric lyrics visualizer hq hd explicit clean original mix radio edit single album mono stereo'.split(' '),
);
const FEAT = /^(?:feat|ft|featuring|with)\b/;

/** lower case, no accents, "&" → "and", punctuation → spaces */
export function norm(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Split an artist credit ("A feat. B", "A & B", "A, B x C") into normalised names. */
export function splitArtists(s: string): string[] {
  return s
    .split(/\s*(?:,|;|\/|&|\+|\band\b|\bx\b|\bvs\.?|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b)\s*/i)
    .map(norm)
    .filter(Boolean);
}

/**
 * Title without the parts that do not change the recording ("(Original Mix)", "- Remastered 2011", "[Official
 * Video]", "(feat. X)"); version parts ("(Extended Mix)", "- Live", "(X Remix)") stay. Featured artists are returned.
 */
export function cleanTitle(title: string): { title: string; featured: string[] } {
  const featured: string[] = [];
  const keep: string[] = [];
  const part = (p: string) => {
    const n = norm(p);
    if (!n) return;
    if (FEAT.test(n)) featured.push(...splitArtists(p.replace(/^\s*(?:feat|ft|featuring|with)\.?\s*/i, '')));
    else if (!n.split(' ').every((w) => NOISE_WORDS.has(w) || /^\d{4}$/.test(w))) keep.push(n);
  };
  // bracketed parts anywhere
  let rest = title.replace(/[([{]([^)\]}]*)[)\]}]/g, (_, inner: string) => {
    part(inner);
    return ' ';
  });
  // inline "Song feat. X"
  rest = rest.replace(/\s(?:feat\.?|ft\.?|featuring)\s+(.*)$/i, (_, who: string) => {
    featured.push(...splitArtists(who));
    return '';
  });
  // " - Remastered 2011", " - Live", " - X Remix"
  const [head, ...dash] = rest.split(/\s[-–—]\s/);
  for (const d of dash) part(d);
  return { title: [norm(head), ...keep].filter(Boolean).join(' '), featured };
}

interface Form {
  rec: TrackRecord;
  /** normalised artist names (empty = unknown) */
  artists: string[];
  /** the whole credit normalised ("simon and garfunkel") */
  full: string;
  /** from a "Title - Artist" file name read the other way round */
  swapped: boolean;
}

export type MatchIndex = Map<string, Form[]>;

/** The (title, artist) readings of a library track: its tags, and its file name ("01 - Artist - Title.mp3"). */
function forms(rec: TrackRecord): { title: string; artist: string; swapped: boolean }[] {
  const out = [{ title: rec.title, artist: rec.artist, swapped: false }];
  const base = rec.fileName
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\d{1,3}\s*[.\-–]\s+/, '') // track number
    .trim();
  const parts = base.split(/\s[-–—]\s/);
  if (parts.length >= 2) {
    out.push({ artist: parts[0], title: parts.slice(1).join(' - '), swapped: false });
    out.push({ artist: parts.slice(1).join(' - '), title: parts[0], swapped: true });
  } else out.push({ artist: '', title: base, swapped: false });
  return out;
}

/** Index the library by normalised title once; matching a song is then a map lookup. */
export function buildIndex(tracks: Iterable<TrackRecord>): MatchIndex {
  const index: MatchIndex = new Map();
  for (const rec of tracks) {
    const seen = new Set<string>();
    for (const f of forms(rec)) {
      const { title, featured } = cleanTitle(f.title);
      if (!title) continue;
      const artist = f.artist.trim();
      const key = `${title}|${norm(artist)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const list = index.get(title) ?? [];
      list.push({ rec, artists: artist ? [...splitArtists(artist), ...featured] : [], full: norm(artist), swapped: f.swapped });
      index.set(title, list);
    }
  }
  return index;
}

const MIN_CONFIDENCE = 0.6;

/** Best local file for a Spotify song, or null when none is safe to call the same recording. */
export function matchSong(song: SpotifySong, index: MatchIndex): LocalMatch | null {
  const { title, featured } = cleanTitle(song.name);
  const candidates = index.get(title);
  if (!candidates) return null;
  const spFull = new Set(song.artists.map(norm));
  const spParts = new Set([...song.artists.flatMap(splitArtists), ...featured]);
  const secs = song.durationMs / 1000;
  const best = new Map<string, { score: number; diff: number }>();
  let artistless = 0;
  for (const c of candidates) {
    const diff = c.rec.duration > 0 && secs > 0 ? Math.abs(c.rec.duration - secs) : NaN; // 0 = not analysed yet
    if (diff > 10) continue; // same name, clearly another recording / edit
    let score: number;
    if (c.artists.length) {
      if (!spFull.has(c.full) && !c.artists.some((a) => spParts.has(a))) continue; // another artist's song
      score = 0.9 - (c.swapped ? 0.1 : 0);
    } else {
      if (!(diff <= 3)) continue; // no artist: only with a matching length
      artistless++;
      score = 0.6;
    }
    if (diff <= 3) score += 0.1;
    else if (diff > 5) score -= 0.2;
    const prev = best.get(c.rec.id);
    if (!prev || score > prev.score) best.set(c.rec.id, { score, diff: Number.isNaN(diff) ? 99 : diff });
  }
  const ranked = [...best.entries()].sort((a, b) => b[1].score - a[1].score || a[1].diff - b[1].diff);
  const top = ranked[0];
  if (!top || top[1].score < MIN_CONFIDENCE) return null;
  // title-only hits: several different files fit, so we cannot tell which one it is
  if (top[1].score < 0.8 && artistless > 1) return null;
  return { id: top[0], confidence: Math.min(1, Math.round(top[1].score * 100) / 100) };
}

/** "Artist - Title" lines for the songs without a local file. */
export function missingList(songs: SpotifySong[]): string {
  return songs.map((s) => `${s.artists.join(', ')} - ${s.name}`).join('\n');
}
