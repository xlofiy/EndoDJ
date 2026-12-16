import { describe, expect, it } from 'vitest';
import type { TrackRecord } from '../src/library/db';
import { buildIndex, cleanTitle, matchSong, missingList, norm, splitArtists, type SpotifySong } from '../src/library/spotify-match';

let n = 0;
const rec = (fileName: string, title = '', artist = '', duration = 0): TrackRecord =>
  ({ id: `t${n++}`, fileName, title, artist, duration, size: 1, lastModified: 1 }) as TrackRecord;
const sp = (name: string, artists: string[], secs = 0): SpotifySong => ({ id: name, name, artists, durationMs: secs * 1000, url: '' });
const match = (song: SpotifySong, ...recs: TrackRecord[]) => matchSong(song, buildIndex(recs));

describe('normalising', () => {
  it('case, accents, punctuation and "&"', () => {
    expect(norm('Beyoncé — Déjà Vu!')).toBe('beyonce deja vu');
    expect(norm('Rock & Roll')).toBe(norm('Rock and Roll'));
    expect(norm("Don't Stop")).toBe('dont stop');
  });

  it('drops parts that do not change the recording, keeps versions', () => {
    expect(cleanTitle('Here Comes the Sun - Remastered 2009').title).toBe('here comes the sun');
    expect(cleanTitle('Here Comes the Sun - 2019 Remaster').title).toBe('here comes the sun');
    expect(cleanTitle('Strobe (Original Mix)').title).toBe('strobe');
    expect(cleanTitle('Strobe (Radio Edit)').title).toBe('strobe');
    expect(cleanTitle('Song [Official Music Video]').title).toBe('song');
    expect(cleanTitle('Strobe (Extended Mix)').title).toBe('strobe extended mix');
    expect(cleanTitle('Song - Live at Wembley').title).toBe('song live at wembley');
    expect(cleanTitle('Song - Foo Remix').title).toBe(cleanTitle('Song (Foo Remix)').title);
  });

  it('pulls featured artists out of titles', () => {
    expect(cleanTitle('Song (feat. B & C)')).toEqual({ title: 'song', featured: ['b', 'c'] });
    expect(cleanTitle('Song ft. B')).toEqual({ title: 'song', featured: ['b'] });
    expect(cleanTitle('Song (with B)').featured).toEqual(['b']);
  });

  it('splits artist credits', () => {
    expect(splitArtists('A feat. B, C & D x E')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('matching', () => {
  it('tags: same title and artist', () => {
    const a = rec('x.mp3', 'Strobe', 'deadmau5', 600);
    expect(match(sp('Strobe - Radio Edit', ['deadmau5'], 600), a)).toEqual({ id: a.id, confidence: 1 });
  });

  it('file name only: "Artist - Title.mp3" and "01 - Artist - Title.mp3"', () => {
    const a = rec('Daft Punk - One More Time.mp3', 'One More Time', 'Daft Punk');
    expect(match(sp('One More Time', ['Daft Punk']), a)?.id).toBe(a.id);
    const b = rec('01 - Daft Punk - Aerodynamic.flac', 'Daft Punk - Aerodynamic', '01');
    expect(match(sp('Aerodynamic', ['Daft Punk']), b)?.id).toBe(b.id);
    const c = rec('Aerodynamic - Daft Punk.mp3', 'Daft Punk', 'Aerodynamic');
    expect(match(sp('Aerodynamic', ['Daft Punk']), c)?.confidence).toBeLessThan(0.9); // swapped reading
  });

  it('featured artists and multi-artist credits', () => {
    const a = rec('x.mp3', 'Titanium', 'David Guetta feat. Sia');
    expect(match(sp('Titanium (feat. Sia)', ['David Guetta', 'Sia']), a)?.id).toBe(a.id);
    const b = rec('x.mp3', 'The Boxer', 'Simon & Garfunkel');
    expect(match(sp('The Boxer', ['Simon & Garfunkel']), b)?.id).toBe(b.id);
    const c = rec('x.mp3', 'Song', 'B');
    expect(match(sp('Song', ['A', 'B']), c)?.id).toBe(c.id);
  });

  it('accents and "&" / "and" on either side', () => {
    const a = rec('x.mp3', 'Deja Vu', 'Beyonce and Jay Z');
    expect(match(sp('Déjà Vu', ['Beyoncé', 'JAY-Z']), a)?.id).toBe(a.id);
  });

  it('no match beats a wrong match', () => {
    expect(match(sp('Strobe', ['deadmau5']), rec('x.mp3', 'Strobe (Extended Mix)', 'deadmau5'))).toBeNull(); // another version
    expect(match(sp('Strobe (Extended Mix)', ['deadmau5']), rec('x.mp3', 'Strobe', 'deadmau5'))).toBeNull();
    expect(match(sp('Hello', ['Adele']), rec('x.mp3', 'Hello', 'Lionel Richie'))).toBeNull(); // another artist
    expect(match(sp('Song', ['A'], 200), rec('x.mp3', 'Song', 'A', 260))).toBeNull(); // another edit (1 min longer)
    expect(match(sp('Song', ['A']), rec('x.mp3', 'Song Two', 'A'))).toBeNull();
    expect(match(sp('Song - Live', ['A']), rec('x.mp3', 'Song', 'A'))).toBeNull();
  });

  it('no artist on the local file: needs a matching length and a single candidate', () => {
    const a = rec('Song.mp3', 'Song', '', 200);
    expect(match(sp('Song', ['A'], 201), a)?.id).toBe(a.id);
    expect(match(sp('Song', ['A']), rec('Song.mp3', 'Song', '', 200))).toBeNull(); // length unknown on Spotify's side
    expect(match(sp('Song', ['A'], 201), rec('Song.mp3', 'Song', '', 0))).toBeNull(); // not analysed yet
    expect(match(sp('Song', ['A'], 201), rec('Song.mp3', 'Song', '', 200), rec('Song (1).mp3', 'Song', '', 202))).toBeNull(); // ambiguous
  });

  it('duration is a tiebreak and an unknown length is not a mismatch', () => {
    const near = rec('a.mp3', 'Song', 'A', 201);
    const far = rec('b.mp3', 'Song', 'A', 209);
    expect(match(sp('Song', ['A'], 200), far, near)?.id).toBe(near.id);
    const unknown = rec('c.mp3', 'Song', 'A', 0);
    expect(match(sp('Song', ['A'], 200), unknown)?.id).toBe(unknown.id);
    expect(match(sp('Song', ['A'], 200), unknown)!.confidence).toBeLessThan(match(sp('Song', ['A'], 200), near)!.confidence);
  });

  it('non-Latin titles', () => {
    const a = rec('x.mp3', '夜に駆ける', 'YOASOBI');
    expect(match(sp('夜に駆ける', ['YOASOBI']), a)?.id).toBe(a.id);
  });

  it('missing list', () => {
    expect(missingList([sp('One', ['A', 'B']), sp('Two', ['C'])])).toBe('A, B - One\nC - Two');
  });
});
