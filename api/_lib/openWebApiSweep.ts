export interface OpenSweepLink {
  title: string;
  uri: string;
}

export interface OpenWebSweepResult {
  replyText: string;
  links: OpenSweepLink[];
  providersUsed: string[];
  providersFailed: string[];
  category: string;
}

function normalizeQuery(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 2200,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'JhonHologramAI/1.0 (Multi-API Research)',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function extractSearchTopic(rawQuery: string): string {
  let clean = rawQuery.trim();
  const prefixes = [
    /^(?:jhon[,:\s]+)?(?:pesquise|pesquisa|busque|busca|procure|procura|me\s+fale|fale|explique|explica|diga|me\s+diga|o\s+que\s+[ée]|quem\s+[ée]|quem\s+foi|onde\s+fica|como\s+funciona|quais\s+s[ãa]o|qual\s+[ée]|sobre)\s+(?:na\s+internet\s+|na\s+web\s+|no\s+google\s+|nos\s+outros\s+apis?\s+)?(?:sobre\s+|a\s+respeito\s+de\s+)?/i,
  ];
  for (const re of prefixes) {
    const stripped = clean.replace(re, '').trim();
    if (stripped.length >= 2) {
      clean = stripped;
    }
  }
  return clean.replace(/[?!.]+$/g, '').trim() || rawQuery.trim();
}

// 1. Keyed Web Search APIs (Tavily / Serper / Brave Search) raced concurrently
async function tryConfiguredSearchApis(
  topic: string,
  providersUsed: string[],
  providersFailed: string[],
): Promise<{ summary: string; links: OpenSweepLink[] } | null> {
  const racers: Array<Promise<{ provider: string; summary: string; links: OpenSweepLink[] }>> = [];

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey) {
    racers.push(
      (async () => {
        try {
          const data = await fetchJsonWithTimeout<{
            answer?: string;
            results?: Array<{ title?: string; url?: string; content?: string }>;
          }>('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: tavilyKey,
              query: topic,
              search_depth: 'basic',
              include_answer: true,
              max_results: 4,
            }),
          });
          const links: OpenSweepLink[] = [];
          const snippets: string[] = [];
          if (data.answer) snippets.push(data.answer.trim());
          for (const r of data.results ?? []) {
            const uri = sanitizeUrl(r.url);
            if (uri) links.push({ title: (r.title || uri).slice(0, 140), uri });
            if (r.content && snippets.length < 2) {
              snippets.push(r.content.trim().slice(0, 240));
            }
          }
          if (snippets.length === 0 && links.length === 0) throw new Error('Empty Tavily');
          return { provider: 'Tavily Search API', summary: snippets.join(' '), links };
        } catch (err) {
          providersFailed.push('Tavily');
          throw err;
        }
      })(),
    );
  }

  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (serperKey) {
    racers.push(
      (async () => {
        try {
          const data = await fetchJsonWithTimeout<{
            answerBox?: { answer?: string; snippet?: string };
            organic?: Array<{ title?: string; link?: string; snippet?: string }>;
          }>('https://google.serper.dev/search', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-API-KEY': serperKey,
            },
            body: JSON.stringify({ q: topic, gl: 'br', hl: 'pt-br', num: 4 }),
          });
          const links: OpenSweepLink[] = [];
          const snippets: string[] = [];
          if (data.answerBox?.answer) snippets.push(data.answerBox.answer);
          else if (data.answerBox?.snippet) snippets.push(data.answerBox.snippet);
          for (const r of data.organic ?? []) {
            const uri = sanitizeUrl(r.link);
            if (uri) links.push({ title: (r.title || uri).slice(0, 140), uri });
            if (r.snippet && snippets.length < 2) snippets.push(r.snippet.trim());
          }
          if (snippets.length === 0 && links.length === 0) throw new Error('Empty Serper');
          return { provider: 'Serper Google API', summary: snippets.join(' '), links };
        } catch (err) {
          providersFailed.push('Serper');
          throw err;
        }
      })(),
    );
  }

  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (braveKey) {
    racers.push(
      (async () => {
        try {
          const data = await fetchJsonWithTimeout<{
            web?: {
              results?: Array<{ title?: string; url?: string; description?: string }>;
            };
          }>(
            `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(
              topic,
            )}&count=4`,
            {
              headers: {
                Accept: 'application/json',
                'X-Subscription-Token': braveKey,
              },
            },
          );
          const links: OpenSweepLink[] = [];
          const snippets: string[] = [];
          for (const r of data.web?.results ?? []) {
            const uri = sanitizeUrl(r.url);
            if (uri) links.push({ title: (r.title || uri).slice(0, 140), uri });
            if (r.description && snippets.length < 2) {
              snippets.push(r.description.replace(/<[^>]+>/g, '').trim());
            }
          }
          if (snippets.length === 0 && links.length === 0) throw new Error('Empty Brave');
          return { provider: 'Brave Search API', summary: snippets.join(' '), links };
        } catch (err) {
          providersFailed.push('Brave Search');
          throw err;
        }
      })(),
    );
  }

  if (racers.length === 0) return null;
  try {
    const win = await Promise.any(racers);
    providersUsed.push(win.provider);
    return { summary: win.summary, links: win.links };
  } catch {
    return null;
  }
}

// 2. Live Weather API (Open-Meteo Geocoding + Forecast)
async function tryWeatherSweep(
  rawQuery: string,
  norm: string,
  userLocation: { lat: number; lng: number } | undefined,
  providersUsed: string[],
  providersFailed: string[],
): Promise<OpenWebSweepResult | null> {
  if (
    !/\b(clima|tempo|previsao|temperatura|vai chover|chuva|calor|frio|graus)\b/.test(
      norm,
    )
  ) {
    return null;
  }

  const cityMatch = rawQuery.match(
    /(?:clima|tempo|previs[ãa]o(?:\s+do\s+tempo)?|temperatura)\s+(?:em|de|para|no|na)\s+([a-zA-ZÀ-ÿ0-9\s,.-]{2,70})/i,
  );
  const cityName = cityMatch?.[1]?.replace(/[?!.]+$/g, '').trim();

  try {
    let lat = userLocation?.lat;
    let lng = userLocation?.lng;
    let label = 'sua localização atual';

    if (cityName) {
      const geo = await fetchJsonWithTimeout<{
        results?: Array<{
          name?: string;
          admin1?: string;
          country?: string;
          latitude?: number;
          longitude?: number;
        }>;
      }>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          cityName,
        )}&count=1&language=pt&format=json`,
      );
      const first = geo.results?.[0];
      if (
        first &&
        typeof first.latitude === 'number' &&
        typeof first.longitude === 'number'
      ) {
        lat = first.latitude;
        lng = first.longitude;
        label = [first.name, first.admin1, first.country]
          .filter(Boolean)
          .join(', ');
      }
    }

    if (typeof lat !== 'number' || typeof lng !== 'number') {
      // Fallback to Brasilia / Sao Paulo if no city or GPS yet
      lat = -23.5505;
      lng = -46.6333;
      label = cityName || 'São Paulo, Brasil';
    }

    const forecast = await fetchJsonWithTimeout<{
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        precipitation?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=1`,
    );

    const c = forecast.current;
    const d = forecast.daily;
    if (!c || typeof c.temperature_2m !== 'number') return null;

    providersUsed.push('Open-Meteo Weather API');
    const maxT = d?.temperature_2m_max?.[0];
    const minT = d?.temperature_2m_min?.[0];
    const rainProb = d?.precipitation_probability_max?.[0];
    const reply = `Em ${label} agora faz ${Math.round(c.temperature_2m)}°C${
      typeof minT === 'number' && typeof maxT === 'number'
        ? ` (mínima de ${Math.round(minT)}°C e máxima de ${Math.round(maxT)}°C hoje)`
        : ''
    }, umidade de ${c.relative_humidity_2m ?? '--'}% e vento de ${Math.round(
      c.wind_speed_10m ?? 0,
    )} km/h${
      typeof rainProb === 'number' ? `, com ${rainProb}% de chance de chuva` : ''
    }.`;

    return {
      replyText: reply,
      links: [
        {
          title: `Previsão Open-Meteo • ${label}`,
          uri: `https://open-meteo.com/`,
        },
      ],
      providersUsed,
      providersFailed,
      category: 'Clima ao Vivo (Multi-API)',
    };
  } catch {
    providersFailed.push('Open-Meteo');
    return null;
  }
}

// 3. Live Currency & Crypto Rates (AwesomeAPI -> ExchangeRate Open -> CoinGecko)
async function tryCurrencyCryptoSweep(
  norm: string,
  providersUsed: string[],
  providersFailed: string[],
): Promise<OpenWebSweepResult | null> {
  const wantsCrypto = /\b(bitcoin|btc|ethereum|eth|solana|sol|cripto)\b/.test(norm);
  const wantsFx = /\b(dolar|euro|libra|cotacao|cambio|moeda|usd|eur)\b/.test(norm);
  if (!wantsCrypto && !wantsFx) return null;

  const parts: string[] = [];
  const links: OpenSweepLink[] = [];

  if (wantsCrypto) {
    try {
      const crypto = await fetchJsonWithTimeout<{
        bitcoin?: { brl?: number; usd?: number };
        ethereum?: { brl?: number; usd?: number };
        solana?: { brl?: number; usd?: number };
      }>(
        'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=brl,usd',
      );
      providersUsed.push('CoinGecko API');
      if (crypto.bitcoin?.brl) {
        parts.push(
          `Bitcoin está em R$ ${crypto.bitcoin.brl.toLocaleString('pt-BR')} (US$ ${crypto.bitcoin.usd?.toLocaleString('en-US') ?? '--'})`,
        );
      }
      if (norm.includes('ethereum') || norm.includes('eth')) {
        if (crypto.ethereum?.brl) {
          parts.push(
            `Ethereum está em R$ ${crypto.ethereum.brl.toLocaleString('pt-BR')}`,
          );
        }
      }
      if (norm.includes('solana') || norm.includes('sol')) {
        if (crypto.solana?.brl) {
          parts.push(
            `Solana está em R$ ${crypto.solana.brl.toLocaleString('pt-BR')}`,
          );
        }
      }
      links.push({ title: 'Cotação CoinGecko ao vivo', uri: 'https://www.coingecko.com/' });
    } catch {
      providersFailed.push('CoinGecko');
    }
  }

  if (wantsFx) {
    // Try Open ExchangeRate API first, then AwesomeAPI if available
    let fxResolved = false;
    try {
      const fx = await fetchJsonWithTimeout<{
        rates?: Record<string, number>;
      }>('https://open.er-api.com/v6/latest/USD');
      const usdBrl = fx.rates?.BRL;
      const usdEur = fx.rates?.EUR;
      if (typeof usdBrl === 'number' && usdBrl > 0) {
        providersUsed.push('ExchangeRate Open API');
        const eurBrl =
          typeof usdEur === 'number' && usdEur > 0 ? usdBrl / usdEur : null;
        parts.push(
          `O Dólar americano (USD) está cotado a R$ ${usdBrl
            .toFixed(2)
            .replace('.', ',')}${
            eurBrl ? ` e o Euro (EUR) a R$ ${eurBrl.toFixed(2).replace('.', ',')}` : ''
          }.`,
        );
        links.push({
          title: 'Câmbio ExchangeRate API',
          uri: 'https://www.exchangerate-api.com/',
        });
        fxResolved = true;
      }
    } catch {
      providersFailed.push('ExchangeRate-API');
    }

    if (!fxResolved) {
      try {
        const aw = await fetchJsonWithTimeout<{
          USDBRL?: { bid?: string };
          EURBRL?: { bid?: string };
        }>('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL');
        const usd = Number(aw.USDBRL?.bid);
        const eur = Number(aw.EURBRL?.bid);
        if (Number.isFinite(usd) && usd > 0) {
          providersUsed.push('AwesomeAPI Câmbio');
          parts.push(
            `O Dólar hoje está em R$ ${usd.toFixed(2).replace('.', ',')}${
              Number.isFinite(eur) && eur > 0
                ? ` e o Euro em R$ ${eur.toFixed(2).replace('.', ',')}`
                : ''
            }.`,
          );
          links.push({
            title: 'AwesomeAPI Cotações',
            uri: 'https://economia.awesomeapi.com.br/',
          });
        }
      } catch {
        providersFailed.push('AwesomeAPI');
      }
    }
  }

  if (parts.length === 0) return null;
  return {
    replyText: parts.join(' '),
    links,
    providersUsed,
    providersFailed,
    category: 'Câmbio & Cripto (Multi-API)',
  };
}

// 4. BrasilAPI (CEP, Feriados, DDD)
async function tryBrasilApiSweep(
  rawQuery: string,
  norm: string,
  providersUsed: string[],
  providersFailed: string[],
): Promise<OpenWebSweepResult | null> {
  const cepMatch = rawQuery.match(/\b(\d{5})[-\s]?(\d{3})\b/);
  if (cepMatch) {
    const cep = `${cepMatch[1]}${cepMatch[2]}`;
    try {
      const data = await fetchJsonWithTimeout<{
        cep?: string;
        street?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
      }>(`https://brasilapi.com.br/api/cep/v2/${cep}`);
      if (data.city) {
        providersUsed.push('BrasilAPI CEP');
        return {
          replyText: `O CEP ${cepMatch[1]}-${cepMatch[2]} corresponde a ${[
            data.street,
            data.neighborhood,
            `${data.city} - ${data.state}`,
          ]
            .filter(Boolean)
            .join(', ')}.`,
          links: [
            {
              title: `Consulta CEP ${cep}`,
              uri: `https://brasilapi.com.br/api/cep/v2/${cep}`,
            },
          ],
          providersUsed,
          providersFailed,
          category: 'CEP & Endereços (BrasilAPI)',
        };
      }
    } catch {
      providersFailed.push('BrasilAPI CEP');
    }
  }

  if (/\b(feriado|feriados)\b/.test(norm)) {
    const yearMatch = rawQuery.match(/\b(20\d{2})\b/);
    const year = yearMatch?.[1] || String(new Date().getFullYear());
    try {
      const holidays = await fetchJsonWithTimeout<
        Array<{ date: string; name: string }>
      >(`https://brasilapi.com.br/api/feriados/v1/${year}`);
      if (Array.isArray(holidays) && holidays.length > 0) {
        providersUsed.push('BrasilAPI Feriados');
        const todayIso = new Date().toISOString().slice(0, 10);
        const upcoming = holidays
          .filter((h) => h.date >= todayIso)
          .slice(0, 4);
        const sample = (upcoming.length > 0 ? upcoming : holidays.slice(0, 4))
          .map((h) => `${h.name} (${h.date.split('-').reverse().join('/')})`)
          .join(', ');
        return {
          replyText: `Feriados nacionais de ${year}: ${sample}.`,
          links: [
            {
              title: `Feriados Nacionais ${year}`,
              uri: `https://brasilapi.com.br/api/feriados/v1/${year}`,
            },
          ],
          providersUsed,
          providersFailed,
          category: 'Calendário Oficial (BrasilAPI)',
        };
      }
    } catch {
      providersFailed.push('BrasilAPI Feriados');
    }
  }

  const dddMatch = norm.match(/\bddd\s*(\d{2})\b/);
  if (dddMatch) {
    try {
      const ddd = await fetchJsonWithTimeout<{
        state?: string;
        cities?: string[];
      }>(`https://brasilapi.com.br/api/ddd/v1/${dddMatch[1]}`);
      if (ddd.state && Array.isArray(ddd.cities)) {
        providersUsed.push('BrasilAPI DDD');
        const sampleCities = ddd.cities.slice(0, 5).join(', ');
        return {
          replyText: `O DDD ${dddMatch[1]} pertence ao estado ${ddd.state}, atendendo ${ddd.cities.length} cidades (como ${sampleCities}).`,
          links: [
            {
              title: `BrasilAPI DDD ${dddMatch[1]}`,
              uri: `https://brasilapi.com.br/api/ddd/v1/${dddMatch[1]}`,
            },
          ],
          providersUsed,
          providersFailed,
          category: 'Telefonia & Cidades (BrasilAPI)',
        };
      }
    } catch {
      providersFailed.push('BrasilAPI DDD');
    }
  }

  return null;
}

// 5. Wikipedia PT + DuckDuckGo Instant Answer + Wikipedia EN sweep
async function tryWikipediaAndDuckDuckGoSweep(
  topic: string,
  providersUsed: string[],
  providersFailed: string[],
): Promise<OpenWebSweepResult | null> {
  const links: OpenSweepLink[] = [];
  let bestAnswer = '';

  // Run Wikipedia PT + DuckDuckGo in parallel so fastest/richest answer responds right away
  const wikiPtPromise = (async () => {
    const search = await fetchJsonWithTimeout<{
      query?: {
        search?: Array<{ title?: string; snippet?: string }>;
      };
    }>(
      `https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        topic,
      )}&format=json&utf8=1&srlimit=3`,
    );
    const first = search.query?.search?.[0];
    if (!first?.title) return null;

    const summary = await fetchJsonWithTimeout<{
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    }>(
      `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        first.title.replace(/\s+/g, '_'),
      )}`,
    );
    const extract = (summary.extract || '').trim();
    const pageUrl = sanitizeUrl(summary.content_urls?.desktop?.page);
    if (!extract) return null;
    const shortExtract = extract
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(' ');
    const foundLinks: OpenSweepLink[] = [];
    if (pageUrl) {
      foundLinks.push({
        title: `${summary.title || first.title} • Wikipédia`,
        uri: pageUrl,
      });
    }
    for (const item of search.query?.search?.slice(1, 3) ?? []) {
      if (item.title) {
        foundLinks.push({
          title: `${item.title} • Wikipédia`,
          uri: `https://pt.wikipedia.org/wiki/${encodeURIComponent(
            item.title.replace(/\s+/g, '_'),
          )}`,
        });
      }
    }
    return { text: shortExtract, links: foundLinks };
  })();

  const ddgPromise = (async () => {
    const data = await fetchJsonWithTimeout<{
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      Answer?: string;
      RelatedTopics?: Array<{
        Text?: string;
        FirstURL?: string;
      }>;
    }>(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(
        topic,
      )}&format=json&no_html=1&skip_disambig=1`,
    );
    const text = (data.Answer || data.AbstractText || '').trim();
    const foundLinks: OpenSweepLink[] = [];
    const absUrl = sanitizeUrl(data.AbstractURL);
    if (absUrl) {
      foundLinks.push({
        title: (data.Heading || topic).slice(0, 120),
        uri: absUrl,
      });
    }
    for (const rel of (data.RelatedTopics ?? []).slice(0, 2)) {
      const relUrl = sanitizeUrl(rel.FirstURL);
      if (relUrl && rel.Text) {
        foundLinks.push({
          title: rel.Text.slice(0, 110),
          uri: relUrl,
        });
      }
    }
    return text || foundLinks.length > 0 ? { text, links: foundLinks } : null;
  })();

  const [wikiPtRes, ddgRes] = await Promise.allSettled([wikiPtPromise, ddgPromise]);

  if (wikiPtRes.status === 'fulfilled' && wikiPtRes.value) {
    providersUsed.push('Wikipédia PT API');
    bestAnswer = wikiPtRes.value.text;
    links.push(...wikiPtRes.value.links);
  } else if (wikiPtRes.status === 'rejected') {
    providersFailed.push('Wikipédia PT');
  }

  if (ddgRes.status === 'fulfilled' && ddgRes.value) {
    providersUsed.push('DuckDuckGo Instant API');
    for (const l of ddgRes.value.links) {
      if (!links.some((existing) => existing.uri === l.uri)) {
        links.push(l);
      }
    }
    if (!bestAnswer && ddgRes.value.text) {
      bestAnswer = ddgRes.value.text;
    }
  } else if (ddgRes.status === 'rejected') {
    providersFailed.push('DuckDuckGo');
  }

  // If neither PT Wikipedia nor DuckDuckGo produced text, automatically sweep Wikipedia EN
  if (!bestAnswer) {
    try {
      const searchEn = await fetchJsonWithTimeout<{
        query?: { search?: Array<{ title?: string }> };
      }>(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          topic,
        )}&format=json&utf8=1&srlimit=2`,
      );
      const firstEn = searchEn.query?.search?.[0];
      if (firstEn?.title) {
        const sumEn = await fetchJsonWithTimeout<{
          title?: string;
          extract?: string;
          content_urls?: { desktop?: { page?: string } };
        }>(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            firstEn.title.replace(/\s+/g, '_'),
          )}`,
        );
        const enText = (sumEn.extract || '').trim();
        if (enText) {
          providersUsed.push('Wikipedia Global API');
          bestAnswer = `Resumo encontrado para ${sumEn.title || firstEn.title}: ${enText
            .split(/(?<=[.!?])\s+/)
            .slice(0, 2)
            .join(' ')}`;
          const enUrl = sanitizeUrl(sumEn.content_urls?.desktop?.page);
          if (enUrl) {
            links.push({
              title: `${sumEn.title || firstEn.title} • Wikipedia`,
              uri: enUrl,
            });
          }
        }
      }
    } catch {
      providersFailed.push('Wikipedia EN');
    }
  }

  if (!bestAnswer && links.length === 0) return null;

  return {
    replyText:
      bestAnswer ||
      `Encontrei ${links.length} referência(s) sobre "${topic}" na varredura multi-API.`,
    links: links.slice(0, 6),
    providersUsed,
    providersFailed,
    category: 'Varredura Multi-API Web',
  };
}

export async function runOpenWebApiSweep(params: {
  queryText: string;
  userLocation?: { lat: number; lng: number };
}): Promise<OpenWebSweepResult | null> {
  const rawQuery = params.queryText.trim();
  if (!rawQuery) return null;

  const norm = normalizeQuery(rawQuery);
  const topic = extractSearchTopic(rawQuery);
  const providersUsed: string[] = [];
  const providersFailed: string[] = [];

  // 1. Live keyed web search APIs (Tavily -> Serper -> Brave Search) if configured
  const keyedSearch = await tryConfiguredSearchApis(
    topic,
    providersUsed,
    providersFailed,
  );
  if (keyedSearch && keyedSearch.summary) {
    return {
      replyText: keyedSearch.summary,
      links: keyedSearch.links.slice(0, 6),
      providersUsed,
      providersFailed,
      category: 'Busca Web Multi-API',
    };
  }

  // 2. Specialized live open APIs (Weather, Currency/Crypto, BrasilAPI CEP/Feriados/DDD)
  const weather = await tryWeatherSweep(
    rawQuery,
    norm,
    params.userLocation,
    providersUsed,
    providersFailed,
  );
  if (weather) return weather;

  const fxCrypto = await tryCurrencyCryptoSweep(
    norm,
    providersUsed,
    providersFailed,
  );
  if (fxCrypto) return fxCrypto;

  const brasilRes = await tryBrasilApiSweep(
    rawQuery,
    norm,
    providersUsed,
    providersFailed,
  );
  if (brasilRes) return brasilRes;

  // 3. Broad Knowledge Sweep across Wikipedia PT, DuckDuckGo Instant API, and Wikipedia Global
  const wikiDdg = await tryWikipediaAndDuckDuckGoSweep(
    topic,
    providersUsed,
    providersFailed,
  );
  if (wikiDdg) {
    if (keyedSearch?.links?.length) {
      wikiDdg.links = [...keyedSearch.links, ...wikiDdg.links].slice(0, 6);
    }
    return wikiDdg;
  }

  return null;
}
