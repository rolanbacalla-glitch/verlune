import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadioAdapter } from '../../src/audio/RadioAdapter';
import { PocketBaseRepository } from '../../src/services/pocketbaseService';
import {
  findFeaturedStationMatch,
  resolveFreshStationByUuidOrName,
} from '../../src/services/radioBrowserService';
import type { Track } from '../../src/types/media';

class MockRadioAudioElement {
  src = '';
  muted = false;
  volume = 1;
  paused = true;
  preload = '';
  crossOrigin: string | null = null;
  currentTime = 0;
  readyState = 1;
  networkState = 2; // NETWORK_LOADING
  error: MediaError | null = null;
  attributes: Record<string, string> = {};
  playCalls = 0;
  onPlayAttempt?: (el: MockRadioAudioElement) => Promise<void> | void;
  private listeners = new Map<string, Array<() => void>>();

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
    if (name === 'src') this.src = '';
  }

  addEventListener(event: string, fn: () => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
  }

  removeEventListener(event: string, fn: () => void): void {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      list.filter((cb) => cb !== fn)
    );
  }

  emit(event: string): void {
    for (const fn of [...(this.listeners.get(event) ?? [])]) {
      fn();
    }
  }

  load(): void {
    // no-op
  }

  async play(): Promise<void> {
    this.playCalls += 1;
    if (this.onPlayAttempt) {
      await this.onPlayAttempt(this);
      return;
    }
    this.paused = false;
    this.readyState = 4;
    this.emit('play');
    this.emit('playing');
  }

  pause(): void {
    this.paused = true;
    this.emit('pause');
  }
}

function makeStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function createBaseRadioTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'radio-9617a958-0601-11e8-ae97-52543be04c81',
    title: 'Paradise Radio',
    artist: 'Eclectic · Rock',
    album: 'Paradise Radio',
    duration: 0,
    coverUrl: 'https://example.com/logo.png',
    palette: {
      primary: '#be123c',
      secondary: '#1e1b4b',
      tertiary: '#38bdf8',
      glow: 'rgba(190, 18, 60, 0.45)',
    },
    source: 'radio',
    isLiveRadio: true,
    qualityBadge: 'LIVE RADIO · US',
    sampleRate: '',
    bitDepth: 'Live Stream',
    format: 'AAC',
    lrcLyrics: '',
    streamUrl: 'https://stale.example.com/dead.aac',
    countryCode: 'US',
    radioStation: {
      stationuuid: '9617a958-0601-11e8-ae97-52543be04c81',
      name: 'Paradise Radio',
      url: 'https://stale.example.com/dead.aac',
      urlResolved: 'https://stale.example.com/dead.aac',
      homepage: 'https://paradise.example.com',
      favicon: 'https://example.com/logo.png',
      countrycode: 'US',
      country: 'United States',
      tags: ['eclectic', 'rock'],
      codec: 'AAC',
      bitrate: 320,
      votes: 500,
    },
    ...overrides,
  };
}

describe('radio connection recovery & listening history preservation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves radio station identity and stream URLs in listening history even when a live song title is active', async () => {
    const localStorageMock = makeStorageMock();
    vi.stubGlobal('window', {
      localStorage: localStorageMock,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });

    const repo = new PocketBaseRepository('https://pb.example.invalid');
    const track = createBaseRadioTrack({
      title: 'FIP Electro',
      liveTrackTitle: 'Bicep — Glue',
      liveTrackArtist: 'Bicep',
      fallbackStreamUrls: ['https://backup.example.com/fip.mp3'],
      radioStation: {
        stationuuid: 'fip-electro-uuid',
        name: 'FIP Electro',
        url: 'https://icecast.radiofrance.fr/fipelectro-hifi.aac',
        urlResolved: 'https://icecast.radiofrance.fr/fipelectro-hifi.aac',
        homepage: 'https://www.radiofrance.fr/fip',
        favicon: 'https://example.com/fip.png',
        countrycode: 'FR',
        country: 'France',
        tags: ['electronic'],
        codec: 'AAC',
        bitrate: 192,
        votes: 1200,
      },
      streamUrl: 'https://icecast.radiofrance.fr/fipelectro-hifi.aac',
    });

    const recorded = await repo.recordHistory(track);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].title).toBe('FIP Electro');
    expect(recorded[0].stationName).toBe('FIP Electro');
    expect(recorded[0].stationuuid).toBe('fip-electro-uuid');
    expect(recorded[0].streamUrl).toBe('https://icecast.radiofrance.fr/fipelectro-hifi.aac');
    expect(recorded[0].fallbackStreamUrls).toEqual(['https://backup.example.com/fip.mp3']);
    expect(recorded[0].isLiveRadio).toBe(true);

    const loaded = await repo.getListeningHistory();
    expect(loaded[0].stationName).toBe('FIP Electro');
    expect(loaded[0].streamUrl).toBe('https://icecast.radiofrance.fr/fipelectro-hifi.aac');
  });

  it('resolves UK featured stations instantly without remote calls and queries /api/radio-station for directory stations', async () => {
    const featured = findFeaturedStationMatch({ name: 'BBC Radio 6 Music' });
    expect(featured?.stationuuid).toBe('uk-bbc-6music');
    expect(featured?.urlResolved).toContain('.m3u8');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          stationuuid: '9617a958-0601-11e8-ae97-52543be04c81',
          name: 'Paradise Radio',
          url: 'https://fresh.example.com/stream.mp3',
          url_resolved: 'https://fresh.example.com/stream-resolved.mp3',
          homepage: 'https://paradise.example.com',
          favicon: '',
          countrycode: 'US',
          country: 'United States',
          tags: 'eclectic,rock',
          codec: 'MP3',
          bitrate: 320,
          votes: 900,
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const refreshed = await resolveFreshStationByUuidOrName({
      stationuuid: '9617a958-0601-11e8-ae97-52543be04c81',
      name: 'Paradise Radio',
      countryCode: 'US',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/radio-station?');
    expect(refreshed?.urlResolved).toBe('https://fresh.example.com/stream-resolved.mp3');
  });

  describe('RadioAdapter runtime candidate refresh & startup stability', () => {
    let createdAudios: MockRadioAudioElement[] = [];

    beforeEach(() => {
      createdAudios = [];
      vi.stubGlobal('navigator', {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) Mobile/15E148',
        maxTouchPoints: 5,
        onLine: true,
      });
      vi.stubGlobal('document', {
        visibilityState: 'visible',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      });
      vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
        location: { href: 'https://verlune.app/player' },
      });
      vi.stubGlobal(
        'Audio',
        vi.fn(function MockAudioCtor() {
          const el = new MockRadioAudioElement();
          createdAudios.push(el);
          return el;
        })
      );
    });

    it('recovers and plays a legacy radio history track that had no saved streamUrl', async () => {
      const adapter = new RadioAdapter();
      const onError = vi.fn();
      const onPlayStateChange = vi.fn();

      adapter.setCandidateRefresher(async () => ({
        streamUrl: 'https://fresh.example.com/recovered.mp3',
        fallbackUrls: ['https://fresh2.example.com/recovered.mp3'],
      }));

      const legacyTrack = createBaseRadioTrack({
        streamUrl: undefined,
        fallbackStreamUrls: undefined,
        radioStation: {
          stationuuid: '9617a958-0601-11e8-ae97-52543be04c81',
          name: 'Paradise Radio',
          url: '',
          urlResolved: '',
          homepage: '',
          favicon: '',
          countrycode: 'US',
          country: '',
          tags: [],
          codec: 'MP3',
          bitrate: 128,
          votes: 0,
        },
      });

      await adapter.load(legacyTrack, {
        onTimeUpdate: vi.fn(),
        onDurationChange: vi.fn(),
        onEnded: vi.fn(),
        onError,
        onPlayStateChange,
      });

      await adapter.play();
      expect(onError).not.toHaveBeenCalled();
      expect(createdAudios.some((el) => el.src.includes(encodeURIComponent('https://fresh.example.com/recovered.mp3')))).toBe(
        true
      );
      adapter.dispose();
    });

    it('refreshes stale stream URLs after cached relays fail instead of giving up immediately', async () => {
      const adapter = new RadioAdapter();
      const onError = vi.fn();
      let refreshCount = 0;

      // Probe responds with confirmed audio content-type so HLS detection skips cleanly
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'audio/mpeg' }),
          body: { cancel: async () => undefined },
        })
      );

      adapter.setCandidateRefresher(async () => {
        refreshCount += 1;
        return {
          streamUrl: 'https://refreshed.example.com/live.mp3',
        };
      });

      const staleTrack = createBaseRadioTrack({
        streamUrl: 'https://dead.example.com/old.mp3',
        radioStation: {
          stationuuid: 'stale-1',
          name: 'Stale Station',
          url: 'https://dead.example.com/old.mp3',
          urlResolved: 'https://dead.example.com/old.mp3',
          homepage: '',
          favicon: '',
          countrycode: 'GB',
          country: 'United Kingdom',
          tags: [],
          codec: 'MP3',
          bitrate: 128,
          votes: 10,
        },
      });

      const playEvents: string[] = [];
      vi.stubGlobal(
        'Audio',
        vi.fn(function MockFailingThenWorkingAudio() {
          const el = new MockRadioAudioElement();
          el.onPlayAttempt = async (instance) => {
            playEvents.push(instance.src);
            if (instance.src.includes('refreshed.example.com')) {
              instance.paused = false;
              instance.readyState = 4;
              instance.emit('play');
              instance.emit('playing');
              return;
            }
            throw new Error('HTTP 502 Bad Gateway');
          };
          createdAudios.push(el);
          return el;
        })
      );

      await adapter.load(staleTrack, {
        onTimeUpdate: vi.fn(),
        onDurationChange: vi.fn(),
        onEnded: vi.fn(),
        onError,
      });

      await adapter.play();
      expect(refreshCount).toBe(1);
      expect(onError).not.toHaveBeenCalled();
      expect(playEvents.some((src) => src.includes('dead.example.com'))).toBe(true);
      expect(playEvents.some((src) => src.includes('refreshed.example.com'))).toBe(true);
      adapter.dispose();
    });

    it('gives actively loading streams 14s startup grace before switching relays', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
        location: { href: 'https://verlune.app/player' },
      });

      const adapter = new RadioAdapter();
      const attemptedSrcs: string[] = [];

      vi.stubGlobal(
        'Audio',
        vi.fn(function SlowConnectAudio() {
          const el = new MockRadioAudioElement();
          el.onPlayAttempt = async (instance) => {
            attemptedSrcs.push(instance.src);
            instance.paused = false;
            instance.readyState = 1; // Still buffering headers/audio
            instance.networkState = 2; // NETWORK_LOADING
          };
          createdAudios.push(el);
          return el;
        })
      );

      await adapter.load(
        createBaseRadioTrack({
          streamUrl: 'https://slow.example.com/stream.mp3',
          radioStation: {
            stationuuid: 'slow-1',
            name: 'Slow Station',
            url: 'https://slow.example.com/stream.mp3',
            urlResolved: 'https://slow.example.com/stream.mp3',
            homepage: '',
            favicon: '',
            countrycode: 'GB',
            country: 'United Kingdom',
            tags: [],
            codec: 'MP3',
            bitrate: 128,
            votes: 10,
          },
        }),
        {
          onTimeUpdate: vi.fn(),
          onDurationChange: vi.fn(),
          onEnded: vi.fn(),
          onError: vi.fn(),
        }
      );

      await adapter.play();
      // After 7.5s (two 3.5s ticks), an actively loading stream should NOT have been aborted yet
      await vi.advanceTimersByTimeAsync(7500);
      expect(attemptedSrcs).toHaveLength(1);

      adapter.dispose();
    });
  });
});
