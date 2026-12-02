export type MediaMode = 'radio' | 'music' | 'tv';

export type MediaAction =
  | 'open'
  | 'play'
  | 'pause'
  | 'resume'
  | 'next'
  | 'previous'
  | 'stop'
  | 'close'
  | 'mute'
  | 'unmute'
  | 'volume_up'
  | 'volume_down';

export interface MediaItem {
  id: string;
  type: MediaMode;
  title: string;
  subtitle: string;
  streamType: 'audio' | 'hls' | 'youtube';
  streamUrl: string;
  youtubeId?: string;
  artworkUrl?: string;
  source: string;
  requestedStep?: string;
  isLive?: boolean;
}

export interface MediaCommandPayload {
  mode: MediaMode;
  action: MediaAction;
  query?: string;
  orderedQueue?: string[];
  items?: MediaItem[];
  autoPlay?: boolean;
  providersUsed?: string[];
  hasYoutubeKey?: boolean;
}

const RADIO_BROWSER_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

const CURATED_RADIOS: Array<MediaItem & { tags: string[] }> = [
  {
    id: 'radio-cur-jovempan',
    type: 'radio',
    title: 'Rádio Jovem Pan 100.9 FM',
    subtitle: 'São Paulo · Pop, Hits & Entretenimento',
    streamType: 'audio',
    streamUrl: 'https://stream.zeno.fm/c45wbq2us3buv',
    source: 'Rádio Ao Vivo',
    isLive: true,
    tags: ['jovem pan', 'pop', 'hits', 'brasil', 'fm', 'radio', 'musica'],
  },
  {
    id: 'radio-cur-mix',
    type: 'radio',
    title: 'Rádio Mix 106.3 FM',
    subtitle: 'São Paulo · Pop, Eletrônica & Jovem',
    streamType: 'audio',
    streamUrl:
      'https://playerservices.streamtheworld.com/api/livestream-redirect/MIXFM_SAOPAULOAAC.aac',
    source: 'Rádio Ao Vivo',
    isLive: true,
    tags: ['mix', 'pop', 'eletronica', 'dance', 'fm', 'hits'],
  },
  {
    id: 'radio-cur-80hits',
    type: 'radio',
    title: '80 Hits Brasil',
    subtitle: 'Brasil · Clássicos Anos 80, Flashback & Rock',
    streamType: 'audio',
    streamUrl: 'https://stm5.painelcast.com:7662/stream',
    source: 'Rádio Ao Vivo',
    isLive: true,
    tags: ['flashback', '80', 'anos 80', 'rock', 'classicos', 'antigas'],
  },
  {
    id: 'radio-cur-jazz',
    type: 'radio',
    title: 'Smooth Jazz Lounge',
    subtitle: 'Internacional · Jazz Suave & Instrumental',
    streamType: 'audio',
    streamUrl: 'https://radio4.vip-radios.fm:18060/stream-128kmp3-SmoothJazzLounge',
    source: 'Rádio Ao Vivo',
    isLive: true,
    tags: ['jazz', 'smooth', 'instrumental', 'relax', 'lofi', 'calma'],
  },
  {
    id: 'radio-cur-somafm-groove',
    type: 'radio',
    title: 'SomaFM Groove Salad',
    subtitle: 'Chillout, Ambient & Eletrônica Leve',
    streamType: 'audio',
    streamUrl: 'https://ice2.somafm.com/groovesalad-128-mp3',
    source: 'SomaFM',
    isLive: true,
    tags: ['lofi', 'chill', 'ambient', 'eletronica', 'foco', 'trabalhar'],
  },
];

const CURATED_OPEN_TV: Array<MediaItem & { tags: string[] }> = [
  {
    id: 'tv-cur-cnn-brasil',
    type: 'tv',
    title: 'CNN Brasil',
    subtitle: 'TV Aberta · Notícias ao Vivo 24h',
    streamType: 'hls',
    streamUrl: 'https://d25usgadhphvwi.cloudfront.net/hls/main.m3u8',
    source: 'TV Aberta Ao Vivo',
    isLive: true,
    tags: ['cnn', 'noticias', 'jornal', 'jornalismo', 'brasil', 'ao vivo', 'tv'],
  },
  {
    id: 'tv-cur-canal-gov',
    type: 'tv',
    title: 'Canal Gov (EBC Brasil)',
    subtitle: 'TV Pública Nacional · Jornalismo & Brasil',
    streamType: 'hls',
    streamUrl: 'https://canalgov-stream.ebc.com.br/index.m3u8',
    source: 'TV Aberta EBC',
    isLive: true,
    tags: ['brasil', 'ebc', 'gov', 'tv brasil', 'noticias', 'geral', 'tv'],
  },
  {
    id: 'tv-cur-canal-educacao',
    type: 'tv',
    title: 'Canal Educação (EBC)',
    subtitle: 'Cultura, Ciência & Educação',
    streamType: 'hls',
    streamUrl: 'https://canaleducacao-stream.ebc.com.br/index.m3u8',
    source: 'TV Aberta EBC',
    isLive: true,
    tags: ['educacao', 'cultura', 'ciencia', 'documentario', 'escola'],
  },
  {
    id: 'tv-cur-classique',
    type: 'tv',
    title: 'Classique TV',
    subtitle: 'Filmes Clássicos & Cinema',
    streamType: 'hls',
    streamUrl: 'https://stmv1.srvif.com/classique/classique/playlist.m3u8',
    source: 'TV Aberta Brasil',
    isLive: true,
    tags: ['filme', 'filmes', 'cinema', 'classico', 'entretenimento'],
  },
  {
    id: 'tv-cur-cindie',
    type: 'tv',
    title: 'CINDIE TV Brasil',
    subtitle: 'Cinema Independente & Séries',
    streamType: 'hls',
    streamUrl: 'https://cc-hqw8u5r1nshjc.akamaized.net/scheduler/scheduleMaster/352.m3u8',
    source: 'TV Streaming Aberta',
    isLive: true,
    tags: ['filme', 'filmes', 'series', 'cinema'],
  },
  {
    id: 'tv-cur-aratu-on',
    type: 'tv',
    title: 'Aratu On TV',
    subtitle: 'Salvador / Bahia · Notícias & Variedades',
    streamType: 'hls',
    streamUrl: 'https://cdn.live.br1.jmvstream.com/w/LVW-9359/LVW9359_XSyReL0QVf/playlist.m3u8',
    source: 'TV Regional Brasil',
    isLive: true,
    tags: ['aratu', 'bahia', 'noticias', 'sbt', 'variedades'],
  },
  {
    id: 'tv-cur-boas-novas',
    type: 'tv',
    title: 'Rede Boas Novas',
    subtitle: 'Brasil · Programação & Música Gospel',
    streamType: 'hls',
    streamUrl: 'https://cdn.jmvstream.com/w/LVW-9375/LVW9375_6i0wPBCHYc/playlist.m3u8',
    source: 'TV Aberta Brasil',
    isLive: true,
    tags: ['gospel', 'musica', 'boas novas', 'familia', 'religiosa'],
  },
  {
    id: 'tv-cur-amazon-sat',
    type: 'tv',
    title: 'Amazon Sat TV',
    subtitle: 'Amazônia · Cultura, Natureza & Regional',
    streamType: 'hls',
    streamUrl: 'https://amazonsat.brasilstream.com.br/hls/amazonsat/index.m3u8',
    source: 'TV Regional Brasil',
    isLive: true,
    tags: ['amazonia', 'amazon', 'natureza', 'cultura', 'norte'],
  },
];

let audiusHostCache: { host: string; expiresAt: number } | null = null;
let iptvCache: {
  entries: Array<{ name: string; categories: string[]; url: string }>;
  expiresAt: number;
} | null = null;

function normStr(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function hasYoutubeApiKey(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY?.trim());
}

async function getAudiusHost(): Promise<string> {
  if (audiusHostCache && Date.now() < audiusHostCache.expiresAt) {
    return audiusHostCache.host;
  }
  try {
    const res = await fetch('https://api.audius.co', {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as { data?: string[] };
      const host = data.data?.[0];
      if (host && host.startsWith('https://')) {
        audiusHostCache = { host, expiresAt: Date.now() + 15 * 60_000 };
        return host;
      }
    }
  } catch {
    // Fallback below
  }
  return 'https://discoveryprovider.audius.co';
}

export async function searchRadioStations(
  query: string,
  limit = 10,
): Promise<{ items: MediaItem[]; providers: string[] }> {
  const q = query.trim();
  const nq = normStr(q);
  const providers: string[] = [];
  const results: MediaItem[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: MediaItem) => {
    if (!item.streamUrl || seenUrls.has(item.streamUrl)) return;
    seenUrls.add(item.streamUrl);
    results.push(item);
  };

  // Prioritize matching curated radios first when query matches known station/tag
  for (const cur of CURATED_RADIOS) {
    if (
      !nq ||
      nq === 'radio' ||
      nq === 'ao vivo' ||
      normStr(cur.title).includes(nq) ||
      cur.tags.some((t) => nq.includes(t) || t.includes(nq))
    ) {
      pushUnique(cur);
    }
  }

  // Query Radio Browser API (free, no API key required)
  const genericRadio = !nq || /^(radio|fm|am|brasil|ao vivo|som|tocar radio)$/i.test(nq);
  const searchParams = new URLSearchParams({
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true',
    limit: '25',
  });
  if (genericRadio) {
    searchParams.set('countrycode', 'BR');
  } else {
    searchParams.set('name', q);
  }

  for (const mirror of RADIO_BROWSER_MIRRORS) {
    try {
      const res = await fetch(
        `${mirror}/json/stations/search?${searchParams.toString()}`,
        {
          headers: { 'User-Agent': 'JhonIA-MediaPlayer/1.0' },
          signal: AbortSignal.timeout(4500),
        },
      );
      if (!res.ok) continue;
      let stations = (await res.json()) as Array<{
        stationuuid?: string;
        name?: string;
        url_resolved?: string;
        url?: string;
        favicon?: string;
        tags?: string;
        country?: string;
        bitrate?: number;
      }>;

      // If name search was sparse, retry by tag (e.g. "sertanejo", "gospel", "rock")
      if ((!Array.isArray(stations) || stations.length < 3) && !genericRadio) {
        const tagParams = new URLSearchParams({
          hidebroken: 'true',
          order: 'clickcount',
          reverse: 'true',
          limit: '20',
          tag: nq,
        });
        const tagRes = await fetch(
          `${mirror}/json/stations/search?${tagParams.toString()}`,
          {
            headers: { 'User-Agent': 'JhonIA-MediaPlayer/1.0' },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (tagRes.ok) {
          const tagStations = (await tagRes.json()) as typeof stations;
          if (Array.isArray(tagStations)) {
            stations = [...(stations || []), ...tagStations];
          }
        }
      }

      if (Array.isArray(stations) && stations.length > 0) {
        providers.push('Radio Browser');
        for (const st of stations) {
          const streamUrl = (st.url_resolved || st.url || '').trim();
          if (!streamUrl.startsWith('https://')) continue;
          // Prefer direct audio streams rather than .pls/.m3u wrappers
          if (/\.(pls|m3u)$/i.test(streamUrl)) continue;
          const cleanName = (st.name || 'Rádio Online').trim().slice(0, 72);
          const tagSummary = (st.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 3)
            .join(' · ');
          pushUnique({
            id: `rb-${st.stationuuid || Math.random().toString(36).slice(2, 9)}`,
            type: 'radio',
            title: cleanName,
            subtitle: [st.country || 'Brasil', tagSummary, st.bitrate ? `${st.bitrate} kbps` : '']
              .filter(Boolean)
              .join(' · '),
            streamType: /\.m3u8($|\?)/i.test(streamUrl) ? 'hls' : 'audio',
            streamUrl,
            artworkUrl:
              st.favicon && st.favicon.startsWith('https://') ? st.favicon : undefined,
            source: 'Radio Browser',
            isLive: true,
          });
          if (results.length >= limit) break;
        }
      }
      if (results.length > 0) break;
    } catch {
      // Try next Radio Browser mirror
    }
  }

  // Always guarantee curated stations if results were empty
  if (results.length === 0) {
    for (const cur of CURATED_RADIOS) {
      pushUnique(cur);
    }
    providers.push('Curadoria Rádios BR');
  }

  return { items: results.slice(0, limit), providers };
}

async function searchYoutubeVideos(
  query: string,
  options: { liveOnly?: boolean; limit?: number },
): Promise<MediaItem[]> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) return [];
  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(options.limit ?? 6),
      q: query,
      key: apiKey,
      regionCode: 'BR',
      relevanceLanguage: 'pt',
    });
    if (options.liveOnly) {
      params.set('eventType', 'live');
    } else {
      params.set('videoCategoryId', '10'); // Music
    }

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
        };
      }>;
    };
    const items: MediaItem[] = [];
    for (const row of data.items ?? []) {
      const videoId = row.id?.videoId;
      if (!videoId) continue;
      items.push({
        id: `yt-${videoId}`,
        type: options.liveOnly ? 'tv' : 'music',
        title: (row.snippet?.title || query).replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
        subtitle: `${row.snippet?.channelTitle || 'YouTube'} · ${options.liveOnly ? 'Ao Vivo' : 'Vídeo Completo'}`,
        streamType: 'youtube',
        streamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`,
        youtubeId: videoId,
        artworkUrl:
          row.snippet?.thumbnails?.high?.url || row.snippet?.thumbnails?.medium?.url,
        source: 'YouTube',
        isLive: Boolean(options.liveOnly),
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function searchMusicTracks(
  query: string,
  limit = 10,
): Promise<{ items: MediaItem[]; providers: string[] }> {
  const cleanQuery = query.trim() || 'top brasil sertanejo pop';
  const providers: string[] = [];
  const results: MediaItem[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: MediaItem) => {
    const key = `${normStr(item.title)}::${normStr(item.subtitle)}`;
    if (!item.streamUrl || seenKeys.has(key)) return;
    seenKeys.add(key);
    results.push(item);
  };

  // Run YouTube (if key present), iTunes Search BR, and Audius in parallel
  const [ytItems, itunesItems, audiusItems, jamendoItems] = await Promise.all([
    searchYoutubeVideos(cleanQuery, { liveOnly: false, limit: 5 }),
    (async (): Promise<MediaItem[]> => {
      try {
        const params = new URLSearchParams({
          term: cleanQuery,
          media: 'music',
          entity: 'song',
          limit: String(Math.min(15, limit + 4)),
          country: 'BR',
        });
        const res = await fetch(
          `https://itunes.apple.com/search?${params.toString()}`,
          { signal: AbortSignal.timeout(5000) },
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            artistName?: string;
            collectionName?: string;
            previewUrl?: string;
            artworkUrl100?: string;
          }>;
        };
        const list: MediaItem[] = [];
        for (const r of data.results ?? []) {
          if (!r.previewUrl || !r.previewUrl.startsWith('https://')) continue;
          const art = r.artworkUrl100
            ? r.artworkUrl100.replace('100x100bb', '400x400bb')
            : undefined;
          list.push({
            id: `itunes-${r.trackId ?? Math.random().toString(36).slice(2, 9)}`,
            type: 'music',
            title: r.trackName || cleanQuery,
            subtitle: [r.artistName, r.collectionName].filter(Boolean).join(' · '),
            streamType: 'audio',
            streamUrl: r.previewUrl,
            artworkUrl: art,
            source: 'iTunes',
            isLive: false,
          });
        }
        return list;
      } catch {
        return [];
      }
    })(),
    (async (): Promise<MediaItem[]> => {
      try {
        const host = await getAudiusHost();
        const res = await fetch(
          `${host}/v1/tracks/search?query=${encodeURIComponent(cleanQuery)}&app_name=JhonIA`,
          { signal: AbortSignal.timeout(4500) },
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          data?: Array<{
            id?: string;
            title?: string;
            user?: { name?: string };
            genre?: string;
            artwork?: { '480x480'?: string; '150x150'?: string };
          }>;
        };
        const list: MediaItem[] = [];
        for (const t of (data.data ?? []).slice(0, 5)) {
          if (!t.id) continue;
          list.push({
            id: `audius-${t.id}`,
            type: 'music',
            title: t.title || cleanQuery,
            subtitle: [t.user?.name || 'Audius', t.genre || 'Faixa Completa']
              .filter(Boolean)
              .join(' · '),
            streamType: 'audio',
            streamUrl: `${host}/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=JhonIA`,
            artworkUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'],
            source: 'Audius',
            isLive: false,
          });
        }
        return list;
      } catch {
        return [];
      }
    })(),
    (async (): Promise<MediaItem[]> => {
      const clientId = process.env.JAMENDO_CLIENT_ID?.trim();
      if (!clientId) return [];
      try {
        const params = new URLSearchParams({
          client_id: clientId,
          format: 'json',
          limit: '6',
          search: cleanQuery,
          audioformat: 'mp32',
        });
        const res = await fetch(
          `https://api.jamendo.com/v3.0/tracks/?${params.toString()}`,
          { signal: AbortSignal.timeout(4500) },
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          results?: Array<{
            id?: string;
            name?: string;
            artist_name?: string;
            album_image?: string;
            audio?: string;
          }>;
        };
        return (data.results ?? [])
          .filter((t) => Boolean(t.audio))
          .map((t) => ({
            id: `jam-${t.id}`,
            type: 'music' as const,
            title: t.name || cleanQuery,
            subtitle: `${t.artist_name || 'Jamendo'} · Faixa Completa`,
            streamType: 'audio' as const,
            streamUrl: t.audio!,
            artworkUrl: t.album_image,
            source: 'Jamendo',
            isLive: false,
          }));
      } catch {
        return [];
      }
    })(),
  ]);

  if (ytItems.length > 0) {
    providers.push('YouTube');
    ytItems.forEach(pushUnique);
  }
  if (itunesItems.length > 0) {
    providers.push('iTunes');
    itunesItems.forEach(pushUnique);
  }
  if (jamendoItems.length > 0) {
    providers.push('Jamendo');
    jamendoItems.forEach(pushUnique);
  }
  if (audiusItems.length > 0) {
    providers.push('Audius');
    audiusItems.forEach(pushUnique);
  }

  return { items: results.slice(0, limit), providers };
}

async function getIptvBrCache(): Promise<
  Array<{ name: string; categories: string[]; url: string }>
> {
  if (iptvCache && Date.now() < iptvCache.expiresAt) {
    return iptvCache.entries;
  }
  try {
    const [sRes, cRes] = await Promise.all([
      fetch('https://iptv-org.github.io/api/streams.json', {
        signal: AbortSignal.timeout(5500),
      }),
      fetch('https://iptv-org.github.io/api/channels.json', {
        signal: AbortSignal.timeout(5500),
      }),
    ]);
    if (!sRes.ok || !cRes.ok) return [];
    const streams = (await sRes.json()) as Array<{ channel?: string; url?: string }>;
    const channels = (await cRes.json()) as Array<{
      id?: string;
      name?: string;
      country?: string;
      categories?: string[];
      is_nsfw?: boolean;
    }>;

    const brMap = new Map<string, { name: string; categories: string[] }>();
    for (const c of channels) {
      if (c.id && c.name && c.country === 'BR' && !c.is_nsfw) {
        brMap.set(c.id, {
          name: c.name,
          categories: Array.isArray(c.categories) ? c.categories : [],
        });
      }
    }

    const entries: Array<{ name: string; categories: string[]; url: string }> = [];
    for (const s of streams) {
      if (!s.channel || !s.url) continue;
      if (!s.url.startsWith('https://') || !s.url.includes('.m3u8')) continue;
      const ch = brMap.get(s.channel);
      if (!ch) continue;
      entries.push({
        name: ch.name,
        categories: ch.categories,
        url: s.url,
      });
    }

    iptvCache = { entries, expiresAt: Date.now() + 15 * 60_000 };
    return entries;
  } catch {
    return [];
  }
}

async function probeHlsCorsPlayable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return false;
    const acao = res.headers.get('access-control-allow-origin');
    return acao === '*';
  } catch {
    return false;
  }
}

export async function searchTvChannels(
  query: string,
  limit = 10,
): Promise<{ items: MediaItem[]; providers: string[] }> {
  const q = query.trim();
  const nq = normStr(q);
  const providers: string[] = [];
  const results: MediaItem[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: MediaItem) => {
    if (!item.streamUrl || seenUrls.has(item.streamUrl)) return;
    seenUrls.add(item.streamUrl);
    results.push(item);
  };

  // Optional YouTube Live TV search when YOUTUBE_API_KEY is present
  if (hasYoutubeApiKey()) {
    const ytQuery =
      !nq || /^(tv|tv ao vivo|televisao|canal|canais)$/i.test(nq)
        ? 'tv brasil ao vivo noticias'
        : `${q} ao vivo`;
    const ytLive = await searchYoutubeVideos(ytQuery, { liveOnly: true, limit: 4 });
    if (ytLive.length > 0) {
      providers.push('YouTube Live');
      ytLive.forEach(pushUnique);
    }
  }

  // Score curated CORS-verified open BR channels
  const scoredCurated = CURATED_OPEN_TV.map((ch) => {
    let score = 1;
    if (nq && !/^(tv|tv ao vivo|televisao|canal|canais|aberta)$/i.test(nq)) {
      if (normStr(ch.title).includes(nq)) score += 10;
      if (ch.tags.some((t) => nq.includes(t) || t.includes(nq))) score += 5;
    }
    return { ch, score };
  }).sort((a, b) => b.score - a.score);

  for (const row of scoredCurated) {
    if (!nq || row.score > 1 || /^(tv|tv ao vivo|televisao|canal|canais|aberta)$/i.test(nq)) {
      pushUnique(row.ch);
    }
  }
  providers.push('TV Aberta Brasil');

  // Supplement with IPTV-org Brazilian open streams verified CORS '*'
  const iptvEntries = await getIptvBrCache();
  if (iptvEntries.length > 0) {
    const genericTv = !nq || /^(tv|tv ao vivo|televisao|canal|canais|aberta)$/i.test(nq);
    const candidates = iptvEntries
      .filter((entry) => {
        if (seenUrls.has(entry.url)) return false;
        if (genericTv) return true;
        const nameNorm = normStr(entry.name);
        const catNorm = normStr(entry.categories.join(' '));
        return nameNorm.includes(nq) || catNorm.includes(nq);
      })
      .slice(0, 12);

    const probed = await Promise.all(
      candidates.map(async (c) => ({
        c,
        ok: await probeHlsCorsPlayable(c.url),
      })),
    );
    const playable = probed.filter((p) => p.ok).map((p) => p.c);
    if (playable.length > 0) {
      providers.push('IPTV-org BR');
      for (const ch of playable) {
        pushUnique({
          id: `iptv-${Buffer.from(ch.url).toString('base64').slice(0, 14)}`,
          type: 'tv',
          title: ch.name,
          subtitle: `TV Aberta · ${ch.categories.join(' · ') || 'Ao Vivo'}`,
          streamType: 'hls',
          streamUrl: ch.url,
          source: 'IPTV-org BR',
          isLive: true,
        });
        if (results.length >= limit) break;
      }
    }
  }

  // Ensure curated channels are always available even on narrow queries
  if (results.length < 3) {
    for (const ch of CURATED_OPEN_TV) {
      pushUnique(ch);
      if (results.length >= limit) break;
    }
  }

  return { items: results.slice(0, limit), providers };
}

export async function resolveMediaSearch(params: {
  mode: MediaMode;
  query?: string;
  orderedQueue?: string[];
}): Promise<{
  mode: MediaMode;
  items: MediaItem[];
  providersUsed: string[];
  hasYoutubeKey: boolean;
}> {
  const mode = params.mode;
  const cleanQueue = (params.orderedQueue ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const effectiveSteps =
    cleanQueue.length > 0
      ? cleanQueue
      : [params.query?.trim() || (mode === 'radio' ? 'Brasil FM' : mode === 'tv' ? 'TV Aberta' : 'Top Brasil')];

  const allItems: MediaItem[] = [];
  const providerSet = new Set<string>();
  const seenIds = new Set<string>();

  if (effectiveSteps.length === 1) {
    const step = effectiveSteps[0];
    const res =
      mode === 'radio'
        ? await searchRadioStations(step, 12)
        : mode === 'tv'
          ? await searchTvChannels(step, 10)
          : await searchMusicTracks(step, 12);
    res.providers.forEach((p) => providerSet.add(p));
    for (const item of res.items) {
      if (seenIds.has(item.streamUrl)) continue;
      seenIds.add(item.streamUrl);
      allItems.push({
        ...item,
        ...(cleanQueue.length > 0 ? { requestedStep: `1. ${step}` } : {}),
      });
    }
  } else {
    // Resolve ordered sequence in exact user-specified order!
    const perStepResults = await Promise.all(
      effectiveSteps.map(async (step, idx) => {
        const res =
          mode === 'radio'
            ? await searchRadioStations(step, 4)
            : mode === 'tv'
              ? await searchTvChannels(step, 3)
              : await searchMusicTracks(step, 4);
        return { step, idx, res };
      }),
    );

    for (const { step, idx, res } of perStepResults) {
      res.providers.forEach((p) => providerSet.add(p));
      let addedForStep = 0;
      for (const item of res.items) {
        if (seenIds.has(item.streamUrl)) continue;
        seenIds.add(item.streamUrl);
        allItems.push({
          ...item,
          id: `${item.id}-step${idx + 1}`,
          requestedStep: `${idx + 1}. ${step}`,
        });
        addedForStep += 1;
        if (addedForStep >= 2) break; // Top 2 matches per ordered request
      }
    }
  }

  return {
    mode,
    items: allItems,
    providersUsed: Array.from(providerSet),
    hasYoutubeKey: hasYoutubeApiKey(),
  };
}

export function parseOrderedQueueFromText(rawFragment: string): string[] {
  const cleaned = rawFragment
    .replace(/\b(na ordem|nessa ordem|nesta ordem|em ordem|seguindo a ordem|por favor|pra mim|para mim|rob[oô]|jhon)\b/gi, ' ')
    .replace(/^(?:de|da|do|das|dos|o|a|os|as|um|uma|uns|umas|musicas?|m[uú]sica|som|radio|r[aá]dio|tv|canal|canais|playlist|fila)\s+/i, '')
    .trim();

  if (!cleaned) return [];

  const parts = cleaned
    .split(/\s*(?:,|;|\be\s+depois\b|\bdepois\b|\bem\s+seguida\b|\bna\s+sequ[eê]ncia\b|\be\s+por\s+[uú]ltimo\b|\bpor\s+[uú]ltimo\b|\be\s+tamb[eé]m\b)\s*/i)
    .map((p) =>
      p
        .replace(/^(?:toca|tocar|coloca|colocar|bota|botar|ouvir|abre|abrir|de|do|da|e)\s+/i, '')
        .trim(),
    )
    .filter((p) => p.length >= 2 && p.length <= 80);

  if (parts.length <= 1) {
    return parts;
  }
  return parts.slice(0, 8);
}

export function detectMediaIntentFromText(rawText: string): {
  mode: MediaMode;
  action: MediaAction;
  query?: string;
  orderedQueue?: string[];
} | null {
  const text = rawText.trim();
  if (!text) return null;
  const norm = normStr(text);

  // Never hijack explicit site/system creation requests unless playback/player is asked
  const isSiteOrSystemBuild =
    /\b(crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gerar|gere|template|modelo|pdv|folha|ponto)\b/.test(
      norm,
    ) && /\b(site|sistema|pagina|app|aplicativo|painel|dashboard)\b/.test(norm);
  if (isSiteOrSystemBuild) return null;

  // Quick playback control verbs when user refers to music/radio/tv/player
  const mentionsMediaSubject =
    /\b(radio|tv|televisao|musica|musicas|som|player|faixa|canal|estacao|playlist)\b/.test(
      norm,
    );

  if (
    /\b(fecha|fechar|feche|desliga|desligar|desligue)\b/.test(norm) &&
    mentionsMediaSubject
  ) {
    const mode: MediaMode = /\btv|televisao|canal\b/.test(norm)
      ? 'tv'
      : /\bradio|estacao\b/.test(norm)
        ? 'radio'
        : 'music';
    return { mode, action: 'close' };
  }

  if (
    /\b(pausa|pausar|pause|para|parar|pare|silencia|muta|mudo)\b/.test(norm) &&
    mentionsMediaSubject
  ) {
    const mode: MediaMode = /\btv|televisao|canal\b/.test(norm)
      ? 'tv'
      : /\bradio|estacao\b/.test(norm)
        ? 'radio'
        : 'music';
    return {
      mode,
      action: /\b(muta|mudo|silencia)\b/.test(norm)
        ? 'mute'
        : /\b(para|parar|pare)\b/.test(norm)
          ? 'stop'
          : 'pause',
    };
  }

  if (
    /\b(proxima|proximo|avanca|avancar|pula|pular)\b/.test(norm) &&
    mentionsMediaSubject
  ) {
    const mode: MediaMode = /\btv|televisao|canal\b/.test(norm)
      ? 'tv'
      : /\bradio|estacao\b/.test(norm)
        ? 'radio'
        : 'music';
    return { mode, action: 'next' };
  }

  if (
    /\b(anterior|volta|voltar)\b/.test(norm) &&
    mentionsMediaSubject
  ) {
    const mode: MediaMode = /\btv|televisao|canal\b/.test(norm)
      ? 'tv'
      : /\bradio|estacao\b/.test(norm)
        ? 'radio'
        : 'music';
    return { mode, action: 'previous' };
  }

  if (
    /\b(continua|continuar|retoma|retomar|despausa)\b/.test(norm) &&
    mentionsMediaSubject
  ) {
    const mode: MediaMode = /\btv|televisao|canal\b/.test(norm)
      ? 'tv'
      : /\bradio|estacao\b/.test(norm)
        ? 'radio'
        : 'music';
    return { mode, action: 'resume' };
  }

  // Opening / Playing commands
  const playOrOpenVerb =
    /\b(ativa|ativar|ative|liga|ligar|ligue|abre|abrir|abra|toca|tocar|toque|coloca|colocar|coloque|bota|botar|bote|poe|por|ouvir|escutar|assistir|play|player)\b/.test(
      norm,
    );

  if (!playOrOpenVerb && !mentionsMediaSubject) {
    return null;
  }

  // Must either use an explicit playback/open media phrase OR mention radio/tv/music with intent
  const explicitTrigger =
    /\b(ativa o som|ativar o som|liga a tv|ligar a tv|abre a tv|abrir a tv|abre o radio|abrir o radio|liga o radio|ligar o radio|player de|toca musica|tocar musica|coloca musica|coloca na radio|coloca na tv|toca radio|toca uma musica|quero ouvir|assistir tv|ver tv)\b/.test(
      norm,
    ) ||
    (playOrOpenVerb && mentionsMediaSubject);

  if (!explicitTrigger) {
    return null;
  }

  // Determine mode
  let mode: MediaMode = 'music';
  if (/\b(tv|televisao|canal|canais|telejornal|cnn|bandnews|record news|canal gov|cultura)\b/.test(norm)) {
    mode = 'tv';
  } else if (/\b(radio|radios|estacao|estacoes|fm|am|jovem pan|cbn|antena 1|alpha fm|mix fm)\b/.test(norm)) {
    mode = 'radio';
  } else {
    mode = 'music';
  }

  // Extract the query / ordered list after the trigger words
  let extracted = text
    .replace(
      /^.*?\b(?:toca|tocar|toque|coloca|colocar|coloque|bota|botar|bote|ouvir|escutar|assistir|sintoniza|sintonizar|no canal|na radio|na r[aá]dio|na tv|player de m[uú]sica|player de r[aá]dio|player de tv|som de r[aá]dio|som de tv)\b/i,
      '',
    )
    .trim();

  if (!extracted || extracted.length < 2 || /^(e|ou|a|o|tv|radio|r[aá]dio|musica|m[uú]sica|pra mim|para mim)$/i.test(normStr(extracted))) {
    extracted = '';
  }

  const orderedQueue = extracted ? parseOrderedQueueFromText(extracted) : [];
  const primaryQuery = orderedQueue[0] || extracted || undefined;

  return {
    mode,
    action: 'play',
    query: primaryQuery,
    orderedQueue: orderedQueue.length > 0 ? orderedQueue : undefined,
  };
}
