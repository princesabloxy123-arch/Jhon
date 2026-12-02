export interface CityPhotoItem {
  photoUri: string;
  placeName: string;
  formattedAddress: string;
  googleMapsUri: string;
  attributionName: string;
  attributionUri: string;
}

export interface CitySearchResult {
  query: string;
  placeName: string;
  formattedAddress: string;
  location: { lat: number; lng: number } | null;
  googleMapsUri: string;
  photos: CityPhotoItem[];
  quotaExceeded?: boolean;
}

export interface TouristSpotItem {
  id: string;
  name: string;
  category: string;
  address: string;
  location: { lat: number; lng: number };
  googleMapsUri: string;
  photoUri?: string;
}

export interface TourismDiscoveryResult {
  source: 'google-places' | 'openstreetmap' | 'custom-gps' | 'wikipedia';
  queryUsed: string;
  spots: TouristSpotItem[];
  quotaExceeded?: boolean;
}

interface CustomGpsSlot {
  id: string;
  url: string;
  token: string;
}

const googleKeyCooldownMap = new Map<string, number>();
const GOOGLE_KEY_QUOTA_COOLDOWN_MS = 10 * 60_000;

function splitEnvList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSafeGpsUrl(raw?: string): string {
  const val = raw?.trim() || '';
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getDedicatedGpsApiToken(): string {
  return (
    process.env.GPS_API_TOKEN ||
    process.env.GPS_API_KEY ||
    process.env.GOOGLE_GPS_API_KEY ||
    process.env.VITE_GPS_API_KEY ||
    ''
  ).trim();
}

export function getConfiguredGoogleMapsKeys(): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  const pushKey = (raw?: string) => {
    const clean = raw?.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    keys.push(clean);
  };

  pushKey(process.env.GOOGLE_MAPS_API_KEY);
  pushKey(process.env.VITE_GOOGLE_MAPS_API_KEY);
  pushKey(process.env.GOOGLE_GPS_API_KEY);
  pushKey(process.env.VITE_GPS_API_KEY);

  for (let i = 1; i <= 10; i++) {
    pushKey(process.env[`GOOGLE_MAPS_API_KEY_${i}`]);
  }
  for (const extra of splitEnvList(process.env.GOOGLE_MAPS_API_KEYS)) {
    pushKey(extra);
  }

  return keys;
}

function getReadyGoogleMapsKeys(): string[] {
  const now = Date.now();
  return getConfiguredGoogleMapsKeys().filter((key) => {
    const until = googleKeyCooldownMap.get(key) ?? 0;
    return until <= now;
  });
}

function markGoogleKeyCooldown(key: string) {
  googleKeyCooldownMap.set(key, Date.now() + GOOGLE_KEY_QUOTA_COOLDOWN_MS);
}

export function getGoogleMapsApiKey(): string {
  return getConfiguredGoogleMapsKeys()[0] || getDedicatedGpsApiToken();
}

export function getConfiguredCustomGpsSlots(): CustomGpsSlot[] {
  const slots: CustomGpsSlot[] = [];
  const seen = new Set<string>();

  const pushSlot = (id: string, rawUrl?: string, rawToken?: string) => {
    const url = normalizeSafeGpsUrl(rawUrl);
    if (!url) return;
    const token = rawToken?.trim() || '';
    const dedupe = `${url}::${token}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    slots.push({ id, url, token });
  };

  pushSlot('gps-custom-primary', process.env.GPS_API_URL, getDedicatedGpsApiToken());

  for (let i = 1; i <= 10; i++) {
    pushSlot(
      `gps-custom-${i}`,
      process.env[`GPS_API_URL_${i}`],
      process.env[`GPS_API_TOKEN_${i}`] ||
        process.env[`GPS_API_KEY_${i}`] ||
        getDedicatedGpsApiToken(),
    );
  }

  const listUrls = splitEnvList(process.env.GPS_API_URLS);
  const listTokens = splitEnvList(
    process.env.GPS_API_TOKENS || process.env.GPS_API_KEYS,
  );
  listUrls.forEach((u, idx) => {
    pushSlot(
      `gps-custom-list-${idx + 1}`,
      u,
      listTokens[idx] || getDedicatedGpsApiToken(),
    );
  });

  return slots;
}

function parseDirectGpsCoordinates(
  raw: string,
): { lat: number; lng: number } | null {
  const match = raw
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

function buildHeadersWithOptionalToken(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'JhonHologramAI/1.0',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers['x-api-key'] = token;
  }
  return headers;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5500,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaCustomGpsPool(
  query: string,
  userLatLng?: { lat: number; lng: number },
): Promise<CitySearchResult | null> {
  const slots = getConfiguredCustomGpsSlots();
  for (const slot of slots) {
    const res = await fetchJsonWithTimeout<{
      placeName?: string;
      name?: string;
      formattedAddress?: string;
      address?: string;
      lat?: number;
      lng?: number;
      lon?: number;
      location?: { lat?: number; lng?: number; latitude?: number; longitude?: number };
      googleMapsUri?: string;
      photos?: CityPhotoItem[];
      results?: Array<{
        placeName?: string;
        name?: string;
        formattedAddress?: string;
        address?: string;
        lat?: number;
        lng?: number;
        lon?: number;
        location?: { lat?: number; lng?: number };
        googleMapsUri?: string;
        photoUri?: string;
      }>;
    }>(
      slot.url,
      {
        method: 'POST',
        headers: buildHeadersWithOptionalToken(slot.token),
        body: JSON.stringify({
          action: 'search',
          mode: 'search',
          query: query.trim().slice(0, 200),
          lat: userLatLng?.lat,
          lng: userLatLng?.lng,
          language: 'pt-BR',
        }),
      },
      6000,
    );

    if (!res.ok || !res.data) continue;
    const payload = res.data;
    const firstResult = Array.isArray(payload.results) ? payload.results[0] : undefined;
    const src = firstResult || payload;
    const rLat =
      typeof src.location?.lat === 'number'
        ? src.location.lat
        : typeof (src.location as { latitude?: number } | undefined)?.latitude === 'number'
          ? (src.location as { latitude: number }).latitude
          : typeof src.lat === 'number'
            ? src.lat
            : null;
    const rLng =
      typeof src.location?.lng === 'number'
        ? src.location.lng
        : typeof (src.location as { longitude?: number } | undefined)?.longitude === 'number'
          ? (src.location as { longitude: number }).longitude
          : typeof src.lng === 'number'
            ? src.lng
            : typeof src.lon === 'number'
              ? src.lon
              : null;

    if (
      rLat !== null &&
      rLng !== null &&
      Number.isFinite(rLat) &&
      Number.isFinite(rLng)
    ) {
      const placeName = src.placeName || src.name || query;
      const formattedAddress = src.formattedAddress || src.address || '';
      const mapsUri =
        src.googleMapsUri ||
        `https://www.google.com/maps/search/?api=1&query=${rLat},${rLng}`;
      const photos: CityPhotoItem[] = Array.isArray(payload.photos)
        ? payload.photos
        : firstResult?.photoUri
          ? [
              {
                photoUri: firstResult.photoUri,
                placeName,
                formattedAddress,
                googleMapsUri: mapsUri,
                attributionName: 'GPS Custom API',
                attributionUri: mapsUri,
              },
            ]
          : [];
      return {
        query,
        placeName,
        formattedAddress,
        location: { lat: rLat, lng: rLng },
        googleMapsUri: mapsUri,
        photos,
      };
    }
  }
  return null;
}

async function discoverTourismViaCustomGpsPool(options: {
  lat?: number;
  lng?: number;
  query: string;
  cycle: number;
}): Promise<TouristSpotItem[]> {
  const slots = getConfiguredCustomGpsSlots();
  for (const slot of slots) {
    const res = await fetchJsonWithTimeout<{
      spots?: Array<Record<string, unknown>>;
      places?: Array<Record<string, unknown>>;
      results?: Array<Record<string, unknown>>;
    }>(
      slot.url,
      {
        method: 'POST',
        headers: buildHeadersWithOptionalToken(slot.token),
        body: JSON.stringify({
          action: 'tourism',
          mode: 'tourism',
          query: options.query,
          lat: options.lat,
          lng: options.lng,
          cycle: options.cycle,
          language: 'pt-BR',
        }),
      },
      6000,
    );

    if (!res.ok || !res.data) continue;
    const rawList =
      (Array.isArray(res.data.spots) && res.data.spots) ||
      (Array.isArray(res.data.places) && res.data.places) ||
      (Array.isArray(res.data.results) && res.data.results) ||
      [];

    const normalized: TouristSpotItem[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      const name = String(
        item.name || item.placeName || item.title || '',
      ).trim();
      const locObj = item.location as
        | { lat?: number; lng?: number; latitude?: number; longitude?: number }
        | undefined;
      const lat =
        typeof locObj?.lat === 'number'
          ? locObj.lat
          : typeof locObj?.latitude === 'number'
            ? locObj.latitude
            : typeof item.lat === 'number'
              ? item.lat
              : null;
      const lng =
        typeof locObj?.lng === 'number'
          ? locObj.lng
          : typeof locObj?.longitude === 'number'
            ? locObj.longitude
            : typeof item.lng === 'number'
              ? item.lng
              : typeof item.lon === 'number'
                ? item.lon
                : null;

      if (!name || lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }

      normalized.push({
        id: String(item.id || `cgps_${i}`),
        name,
        category: String(item.category || 'Ponto Turístico'),
        address: String(
          item.address ||
            item.formattedAddress ||
            `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        ),
        location: { lat, lng },
        googleMapsUri: String(
          item.googleMapsUri ||
            `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
        ),
        photoUri: typeof item.photoUri === 'string' ? item.photoUri : undefined,
      });
    }

    if (normalized.length > 0) {
      return normalized.slice(0, 12);
    }
  }
  return [];
}

async function fetchWikimediaPlacePhotos(
  query: string,
  placeLabel: string,
  formattedAddress: string,
  googleMapsUri: string,
): Promise<CityPhotoItem[]> {
  try {
    const clean = query.trim().slice(0, 120);
    if (!clean) return [];
    const url = `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      clean,
    )}&gsrlimit=6&prop=pageimages%7Cinfo&inprop=url&pithumbsize=960&format=json`;
    const res = await fetchJsonWithTimeout<{
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            fullurl?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    }>(url, {
      headers: { 'User-Agent': 'JhonHologramAI/1.0 (Place Photos)' },
    });

    if (!res.ok || !res.data?.query?.pages) return [];
    const items: CityPhotoItem[] = [];
    for (const page of Object.values(res.data.query.pages)) {
      const uri = page.thumbnail?.source;
      if (!uri) continue;
      items.push({
        photoUri: uri,
        placeName: page.title || placeLabel,
        formattedAddress,
        googleMapsUri: page.fullurl || googleMapsUri,
        attributionName: 'Wikimedia Commons / Wikipédia',
        attributionUri: page.fullurl || 'https://pt.wikipedia.org',
      });
      if (items.length >= 6) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function searchViaOpenStreetMapGps(
  query: string,
): Promise<CitySearchResult | null> {
  const clean = query.trim().slice(0, 200);
  if (!clean) return null;

  // 1. OpenStreetMap Nominatim
  const nomRes = await fetchJsonWithTimeout<
    Array<{
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
    }>
  >(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&accept-language=pt-BR&q=${encodeURIComponent(
      clean,
    )}`,
    {
      headers: { 'User-Agent': 'JhonHologramAI/1.0 (GPS Search)' },
    },
    5500,
  );

  const nomPrimary = nomRes.ok && Array.isArray(nomRes.data) ? nomRes.data[0] : undefined;
  if (nomPrimary?.lat && nomPrimary?.lon) {
    const lat = Number(nomPrimary.lat);
    const lng = Number(nomPrimary.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const placeName = nomPrimary.name || clean;
      const formattedAddress = nomPrimary.display_name || '';
      const googleMapsUri = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
      const photos = await fetchWikimediaPlacePhotos(
        placeName,
        placeName,
        formattedAddress,
        googleMapsUri,
      );
      return {
        query,
        placeName,
        formattedAddress,
        location: { lat, lng },
        googleMapsUri,
        photos,
      };
    }
  }

  // 2. Komoot Photon Geocoder fallback
  const photonRes = await fetchJsonWithTimeout<{
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: {
        name?: string;
        city?: string;
        state?: string;
        country?: string;
      };
    }>;
  }>(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=3`,
    {
      headers: { 'User-Agent': 'JhonHologramAI/1.0 (GPS Photon)' },
    },
    5000,
  );

  const photonFeat = photonRes.ok ? photonRes.data?.features?.[0] : undefined;
  const coords = photonFeat?.geometry?.coordinates;
  if (coords && coords.length >= 2) {
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const p = photonFeat?.properties;
      const placeName = p?.name || p?.city || clean;
      const formattedAddress =
        [p?.name, p?.city, p?.state, p?.country].filter(Boolean).join(', ') ||
        clean;
      const googleMapsUri = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
      const photos = await fetchWikimediaPlacePhotos(
        placeName,
        placeName,
        formattedAddress,
        googleMapsUri,
      );
      return {
        query,
        placeName,
        formattedAddress,
        location: { lat, lng },
        googleMapsUri,
        photos,
      };
    }
  }

  // 3. Open-Meteo Geocoding fallback
  const omRes = await fetchJsonWithTimeout<{
    results?: Array<{
      name?: string;
      admin1?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
    }>;
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      clean,
    )}&count=3&language=pt&format=json`,
    {},
    4500,
  );
  const omPrimary = omRes.ok ? omRes.data?.results?.[0] : undefined;
  if (
    omPrimary &&
    typeof omPrimary.latitude === 'number' &&
    typeof omPrimary.longitude === 'number'
  ) {
    const lat = omPrimary.latitude;
    const lng = omPrimary.longitude;
    const placeName = omPrimary.name || clean;
    const formattedAddress = [
      omPrimary.name,
      omPrimary.admin1,
      omPrimary.country,
    ]
      .filter(Boolean)
      .join(', ');
    const googleMapsUri = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    const photos = await fetchWikimediaPlacePhotos(
      placeName,
      placeName,
      formattedAddress,
      googleMapsUri,
    );
    return {
      query,
      placeName,
      formattedAddress,
      location: { lat, lng },
      googleMapsUri,
      photos,
    };
  }

  return null;
}

export async function searchCityPhotosAndPlace(
  query: string,
  userLatLng?: { lat: number; lng: number },
): Promise<CitySearchResult> {
  const directCoords = parseDirectGpsCoordinates(query);
  if (directCoords) {
    return {
      query,
      placeName: `Coordenadas GPS (${directCoords.lat.toFixed(5)}, ${directCoords.lng.toFixed(5)})`,
      formattedAddress: `Latitude ${directCoords.lat.toFixed(5)}, Longitude ${directCoords.lng.toFixed(5)}`,
      location: directCoords,
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${directCoords.lat},${directCoords.lng}`,
      photos: [],
    };
  }

  // 1. Dedicated Custom GPS API Pool (GPS_API_URL + GPS_API_URL_1..10)
  const customGpsResult = await searchViaCustomGpsPool(query, userLatLng);
  if (customGpsResult) {
    return customGpsResult;
  }

  // 2. Google Places API (New) across all configured keys with quota cooldown failover
  const googleKeys = getReadyGoogleMapsKeys();
  for (const apiKey of googleKeys) {
    const endpoint = 'https://places.googleapis.com/v1/places:searchText';
    const body: Record<string, unknown> = {
      textQuery: query.trim().slice(0, 200),
      languageCode: 'pt-BR',
      pageSize: 5,
    };

    if (
      userLatLng &&
      Number.isFinite(userLatLng.lat) &&
      Number.isFinite(userLatLng.lng)
    ) {
      body.locationBias = {
        circle: {
          center: {
            latitude: userLatLng.lat,
            longitude: userLatLng.lng,
          },
          radius: 50000,
        },
      };
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.photos',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify(body),
      });

      if (res.status === 429) {
        markGoogleKeyCooldown(apiKey);
        continue;
      }

      const json = (await res.json()) as {
        error?: { status?: string; message?: string };
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
          googleMapsUri?: string;
          photos?: Array<{
            name?: string;
            authorAttributions?: Array<{
              displayName?: string;
              uri?: string;
            }>;
          }>;
        }>;
      };

      if (!res.ok) {
        if (json?.error?.status === 'RESOURCE_EXHAUSTED') {
          markGoogleKeyCooldown(apiKey);
        }
        continue;
      }

      const places = json.places ?? [];
      const primary = places[0];
      if (!primary) continue;

      const photos: CityPhotoItem[] = [];
      const candidatePhotos: Array<{
        photoName: string;
        placeName: string;
        formattedAddress: string;
        googleMapsUri: string;
        attributionName: string;
        attributionUri: string;
      }> = [];

      for (const place of places) {
        const pName = place.displayName?.text || query;
        const pAddr = place.formattedAddress || '';
        const pUri = place.googleMapsUri || '';
        for (const ph of place.photos ?? []) {
          if (!ph.name) continue;
          const attr = ph.authorAttributions?.[0];
          candidatePhotos.push({
            photoName: ph.name,
            placeName: pName,
            formattedAddress: pAddr,
            googleMapsUri: pUri,
            attributionName: attr?.displayName || 'Google Maps Colaboradores',
            attributionUri: attr?.uri
              ? attr.uri.startsWith('//')
                ? `https:${attr.uri}`
                : attr.uri
              : pUri,
          });
          if (candidatePhotos.length >= 6) break;
        }
        if (candidatePhotos.length >= 6) break;
      }

      const resolvedPhotos = await Promise.all(
        candidatePhotos.map(async (item) => {
          try {
            const mediaRes = await fetch(
              `https://places.googleapis.com/v1/${item.photoName}/media?maxHeightPx=720&maxWidthPx=1080&skipHttpRedirect=true`,
              {
                method: 'GET',
                headers: {
                  'X-Goog-Api-Key': apiKey,
                  'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
                },
              },
            );
            if (!mediaRes.ok) return null;
            const mediaJson = (await mediaRes.json()) as { photoUri?: string };
            if (!mediaJson.photoUri) return null;
            return {
              photoUri: mediaJson.photoUri,
              placeName: item.placeName,
              formattedAddress: item.formattedAddress,
              googleMapsUri: item.googleMapsUri,
              attributionName: item.attributionName,
              attributionUri: item.attributionUri,
            } satisfies CityPhotoItem;
          } catch {
            return null;
          }
        }),
      );

      for (const r of resolvedPhotos) {
        if (r) photos.push(r);
      }

      return {
        query,
        placeName: primary.displayName?.text || query,
        formattedAddress: primary.formattedAddress || '',
        location:
          typeof primary.location?.latitude === 'number' &&
          typeof primary.location?.longitude === 'number'
            ? {
                lat: primary.location.latitude,
                lng: primary.location.longitude,
              }
            : null,
        googleMapsUri: primary.googleMapsUri || '',
        photos,
      };
    } catch {
      continue;
    }
  }

  // 3. Automatic Multi-API Open GPS Failover (Nominatim + Photon + Open-Meteo + Wikimedia Photos)
  const osmFallback = await searchViaOpenStreetMapGps(query);
  if (osmFallback) return osmFallback;

  return {
    query,
    placeName: query,
    formattedAddress: 'Local não encontrado',
    location: null,
    googleMapsUri: '',
    photos: [],
  };
}

const TOURISM_DISCOVERY_QUERIES = [
  'pontos turísticos famosos do Brasil',
  'parques nacionais e cachoeiras turismo Brasil',
  'monumentos históricos e museus turismo Brasil',
  'mirantes e praias turísticas Brasil',
  'patrimônios culturais e turísticos da humanidade',
  'principais atrações turísticas América do Sul',
];

const TOURISM_CYCLE_SEEDS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729 },
  { label: 'São Paulo', lat: -23.5505, lng: -46.6333 },
  { label: 'Salvador', lat: -12.9714, lng: -38.5014 },
  { label: 'Foz do Iguaçu', lat: -25.5163, lng: -54.5854 },
  { label: 'Florianópolis', lat: -27.5954, lng: -48.548 },
  { label: 'Manaus', lat: -3.119, lng: -60.0217 },
  { label: 'Ouro Preto', lat: -20.3856, lng: -43.5036 },
  { label: 'Brasília', lat: -15.7975, lng: -47.8919 },
];

async function resolvePlacePhotoUri(
  photoName: string,
  apiKey: string,
): Promise<string | undefined> {
  try {
    const mediaRes = await fetch(
      `https://places.googleapis.com/v1/${photoName}/media?maxHeightPx=320&maxWidthPx=480&skipHttpRedirect=true`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      },
    );
    if (!mediaRes.ok) return undefined;
    const mediaJson = (await mediaRes.json()) as { photoUri?: string };
    return mediaJson.photoUri || undefined;
  } catch {
    return undefined;
  }
}

function classifyTouristCategory(title: string, desc?: string): string {
  const text = `${title} ${desc || ''}`.toLowerCase();
  if (/parque|jardim|reserva|floresta|bosque/.test(text)) return 'Parque';
  if (/museu|pinacoteca|memorial|instituto/.test(text)) return 'Museu';
  if (/praia|ilha|lagoa|baía|baia/.test(text)) return 'Praia & Natureza';
  if (/catedral|igreja|basílica|basilica|mosteiro|santuário|santuario/.test(text))
    return 'Patrimônio Religioso';
  if (/teatro|palácio|palacio|castelo|forte|fortaleza/.test(text))
    return 'Patrimônio Histórico';
  if (/mirante|morro|pão de açúcar|pao de acucar|cachoeira|catarata/.test(text))
    return 'Mirante & Paisagem';
  if (/monumento|estátua|estatua|marco|praça|praca/.test(text))
    return 'Monumento';
  return 'Ponto Turístico';
}

async function discoverTourismViaWikipedia(options: {
  lat?: number;
  lng?: number;
  cleanQuery: string;
  cycleIdx: number;
}): Promise<TouristSpotItem[]> {
  type WikiPage = {
    pageid?: number;
    title?: string;
    description?: string;
    fullurl?: string;
    coordinates?: Array<{ lat?: number; lon?: number }>;
    thumbnail?: { source?: string };
  };

  let targetLat = options.lat;
  let targetLng = options.lng;

  // If user searched a city/place without coordinates, resolve its coordinates first
  if (
    (typeof targetLat !== 'number' || typeof targetLng !== 'number') &&
    options.cleanQuery
  ) {
    const geo = await searchViaOpenStreetMapGps(options.cleanQuery);
    if (geo?.location) {
      targetLat = geo.location.lat;
      targetLng = geo.location.lng;
    }
  }

  // If no coordinates and no user query, rotate across scenic Brazilian cities per cycle
  if (typeof targetLat !== 'number' || typeof targetLng !== 'number') {
    const seed = TOURISM_CYCLE_SEEDS[options.cycleIdx % TOURISM_CYCLE_SEEDS.length];
    targetLat = seed.lat;
    targetLng = seed.lng;
  }

  const seen = new Set<string>();
  const spots: TouristSpotItem[] = [];

  const pushWikiPages = (pages: Record<string, WikiPage> | undefined) => {
    if (!pages) return;
    const list = Object.values(pages);
    // Prioritize pages with landmark keywords & photos first
    list.sort((a, b) => {
      const score = (p: WikiPage) => {
        let s = p.thumbnail?.source ? 3 : 0;
        const txt = `${p.title || ''} ${p.description || ''}`.toLowerCase();
        if (
          /(parque|museu|catedral|teatro|monumento|praia|mirante|palácio|palacio|mercado|ponte|praça|praca|estátua|estatua|forte|cataratas|lagoa|basílica|basilica|jardim|centro cultural)/.test(
            txt,
          )
        ) {
          s += 5;
        }
        if (/estação|estacao|metrô|metro|linha|rodovia|distrito/.test(txt)) {
          s -= 2;
        }
        return s;
      };
      return score(b) - score(a);
    });

    for (const p of list) {
      const title = p.title?.trim();
      const coord = p.coordinates?.[0];
      if (
        !title ||
        !coord ||
        typeof coord.lat !== 'number' ||
        typeof coord.lon !== 'number' ||
        seen.has(title.toLowerCase())
      ) {
        continue;
      }
      seen.add(title.toLowerCase());
      spots.push({
        id: `wiki_${p.pageid || spots.length}`,
        name: title,
        category: classifyTouristCategory(title, p.description),
        address:
          p.description?.trim() ||
          `${coord.lat.toFixed(4)}, ${coord.lon.toFixed(4)}`,
        location: { lat: coord.lat, lng: coord.lon },
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${coord.lat},${coord.lon}`,
        photoUri: p.thumbnail?.source,
      });
      if (spots.length >= 10) break;
    }
  };

  // 1. Wikipedia PT GeoSearch around target coordinates (fast & reliable)
  const geoUrl = `https://pt.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${targetLat.toFixed(
    5,
  )}%7C${targetLng.toFixed(
    5,
  )}&ggsradius=10000&ggslimit=18&prop=coordinates%7Cpageimages%7Cdescription%7Cinfo&inprop=url&pithumbsize=480&format=json`;

  const geoRes = await fetchJsonWithTimeout<{
    query?: { pages?: Record<string, WikiPage> };
  }>(
    geoUrl,
    { headers: { 'User-Agent': 'JhonHologramAI/1.0 (Tourism GeoSearch)' } },
    5500,
  );
  if (geoRes.ok) {
    pushWikiPages(geoRes.data?.query?.pages);
  }

  // 2. If few results or specific query, also run Wikipedia Tourism Search with coordinates
  if (spots.length < 6) {
    const searchTerm = options.cleanQuery
      ? `atração turística parque museu monumento ${options.cleanQuery}`
      : TOURISM_DISCOVERY_QUERIES[options.cycleIdx % TOURISM_DISCOVERY_QUERIES.length];
    const searchUrl = `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      searchTerm,
    )}&gsrlimit=16&prop=coordinates%7Cpageimages%7Cdescription%7Cinfo&inprop=url&pithumbsize=480&format=json`;
    const searchRes = await fetchJsonWithTimeout<{
      query?: { pages?: Record<string, WikiPage> };
    }>(
      searchUrl,
      { headers: { 'User-Agent': 'JhonHologramAI/1.0 (Tourism Search)' } },
      5500,
    );
    if (searchRes.ok) {
      pushWikiPages(searchRes.data?.query?.pages);
    }
  }

  return spots;
}

async function discoverTourismViaOverpass(
  lat: number,
  lng: number,
): Promise<TouristSpotItem[]> {
  const overpassQuery = `[out:json][timeout:4];(node(around:25000,${lat.toFixed(
    5,
  )},${lng.toFixed(
    5,
  )})["tourism"~"attraction|viewpoint|museum|monument|artwork|theme_park"]["name"];way(around:25000,${lat.toFixed(
    5,
  )},${lng.toFixed(
    5,
  )})["tourism"~"attraction|viewpoint|museum|monument"]["name"];node(around:25000,${lat.toFixed(
    5,
  )},${lng.toFixed(
    5,
  )})["historic"~"monument|memorial|castle|ruins"]["name"];);out center 12;`;

  const mirrors = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  for (const mirror of mirrors) {
    const res = await fetchJsonWithTimeout<{
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat?: number; lon?: number };
        tags?: Record<string, string>;
      }>;
    }>(
      mirror,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'JhonHologramAI/1.0 (GPS Tourism Discovery)',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
      },
      3800,
    );

    if (!res.ok || !res.data?.elements?.length) continue;

    const seen = new Set<string>();
    const spots: TouristSpotItem[] = [];
    for (const el of res.data.elements) {
      const name = el.tags?.name?.trim();
      const sLat = el.lat ?? el.center?.lat;
      const sLng = el.lon ?? el.center?.lon;
      if (
        !name ||
        typeof sLat !== 'number' ||
        typeof sLng !== 'number' ||
        seen.has(name.toLowerCase())
      ) {
        continue;
      }
      seen.add(name.toLowerCase());
      const rawType = el.tags?.tourism || el.tags?.historic || 'turismo';
      const categoryMap: Record<string, string> = {
        attraction: 'Atração Turística',
        viewpoint: 'Mirante',
        museum: 'Museu',
        monument: 'Monumento',
        memorial: 'Memorial Histórico',
        artwork: 'Arte Pública',
        theme_park: 'Parque Temático',
        castle: 'Patrimônio Histórico',
        ruins: 'Sítio Histórico',
      };
      const cityPart =
        el.tags?.['addr:city'] || el.tags?.['addr:suburb'] || '';
      const streetPart = el.tags?.['addr:street'] || '';
      const address =
        [streetPart, cityPart].filter(Boolean).join(', ') ||
        `Coordenadas ${sLat.toFixed(4)}, ${sLng.toFixed(4)}`;
      spots.push({
        id: `osm_${el.id}`,
        name,
        category: categoryMap[rawType] || 'Ponto Turístico',
        address,
        location: { lat: sLat, lng: sLng },
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${sLat},${sLng}`,
      });
      if (spots.length >= 10) break;
    }
    if (spots.length > 0) return spots;
  }

  return [];
}

async function discoverTourismViaNominatim(
  query: string,
): Promise<TouristSpotItem[]> {
  const res = await fetchJsonWithTimeout<
    Array<{
      place_id?: number;
      name?: string;
      display_name?: string;
      type?: string;
      class?: string;
      lat?: string;
      lon?: string;
    }>
  >(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&accept-language=pt-BR&q=${encodeURIComponent(
      query.trim().slice(0, 180),
    )}`,
    {
      headers: { 'User-Agent': 'JhonHologramAI/1.0 (GPS Tourism Search)' },
    },
    5000,
  );
  if (!res.ok || !Array.isArray(res.data)) return [];

  const seen = new Set<string>();
  const spots: TouristSpotItem[] = [];
  for (const r of res.data) {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    const name = (r.name || r.display_name?.split(',')[0] || '').trim();
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    spots.push({
      id: `nom_${r.place_id || spots.length}`,
      name,
      category:
        r.class === 'tourism'
          ? 'Ponto Turístico'
          : r.class === 'historic'
            ? 'Patrimônio Histórico'
            : 'Turismo & Lazer',
      address: r.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      location: { lat, lng },
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    });
  }
  return spots;
}

export async function discoverTouristSpots(options: {
  lat?: number;
  lng?: number;
  query?: string;
  cycle?: number;
}): Promise<TourismDiscoveryResult> {
  const hasCoords =
    typeof options.lat === 'number' &&
    typeof options.lng === 'number' &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lng);

  const cycleIdx = Math.abs(Math.floor(options.cycle ?? 0));
  const cleanQuery = options.query?.trim().slice(0, 180) || '';
  const queryUsed = cleanQuery
    ? cleanQuery.toLowerCase().includes('turis') ||
      cleanQuery.toLowerCase().includes('ponto')
      ? cleanQuery
      : `pontos turísticos e atrações em ${cleanQuery}`
    : hasCoords
      ? 'Pontos turísticos próximos ao seu GPS'
      : TOURISM_DISCOVERY_QUERIES[cycleIdx % TOURISM_DISCOVERY_QUERIES.length];

  // 1. Custom GPS API Pool (GPS_API_URL + GPS_API_URL_1..10)
  const customSpots = await discoverTourismViaCustomGpsPool({
    lat: hasCoords ? options.lat : undefined,
    lng: hasCoords ? options.lng : undefined,
    query: cleanQuery || queryUsed,
    cycle: cycleIdx,
  });
  if (customSpots.length > 0) {
    return {
      source: 'custom-gps',
      queryUsed,
      spots: customSpots,
    };
  }

  // 2. Google Places API (New) across all ready Google Maps keys
  const googleKeys = getReadyGoogleMapsKeys();
  for (const apiKey of googleKeys) {
    try {
      const useNearby = hasCoords && !cleanQuery;
      const endpoint = useNearby
        ? 'https://places.googleapis.com/v1/places:searchNearby'
        : 'https://places.googleapis.com/v1/places:searchText';

      const body: Record<string, unknown> = useNearby
        ? {
            includedTypes: [
              'tourist_attraction',
              'historical_landmark',
              'museum',
              'park',
              'national_park',
            ],
            maxResultCount: 10,
            languageCode: 'pt-BR',
            locationRestriction: {
              circle: {
                center: {
                  latitude: options.lat,
                  longitude: options.lng,
                },
                radius: 35000,
              },
            },
          }
        : {
            textQuery: queryUsed,
            languageCode: 'pt-BR',
            pageSize: 10,
            ...(hasCoords
              ? {
                  locationBias: {
                    circle: {
                      center: {
                        latitude: options.lat,
                        longitude: options.lng,
                      },
                      radius: 50000,
                    },
                  },
                }
              : {}),
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.photos',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify(body),
      });

      if (res.status === 429) {
        markGoogleKeyCooldown(apiKey);
        continue;
      }

      if (res.ok) {
        const json = (await res.json()) as {
          places?: Array<{
            id?: string;
            displayName?: { text?: string };
            formattedAddress?: string;
            shortFormattedAddress?: string;
            location?: { latitude?: number; longitude?: number };
            googleMapsUri?: string;
            primaryTypeDisplayName?: { text?: string };
            photos?: Array<{ name?: string }>;
          }>;
        };

        const rawPlaces = (json.places ?? []).filter(
          (p) =>
            p.displayName?.text &&
            typeof p.location?.latitude === 'number' &&
            typeof p.location?.longitude === 'number',
        );

        if (rawPlaces.length > 0) {
          const photoTargets = rawPlaces.slice(0, 6);
          const photoUris = await Promise.all(
            photoTargets.map((p) =>
              p.photos?.[0]?.name
                ? resolvePlacePhotoUri(p.photos[0].name, apiKey)
                : Promise.resolve(undefined),
            ),
          );

          const spots: TouristSpotItem[] = rawPlaces.map((p, idx) => ({
            id: p.id || `gp_${idx}`,
            name: p.displayName!.text!,
            category: p.primaryTypeDisplayName?.text || 'Ponto Turístico',
            address: p.shortFormattedAddress || p.formattedAddress || '',
            location: {
              lat: p.location!.latitude!,
              lng: p.location!.longitude!,
            },
            googleMapsUri:
              p.googleMapsUri ||
              `https://www.google.com/maps/search/?api=1&query=${p.location!.latitude!},${p.location!.longitude!}`,
            photoUri: idx < photoUris.length ? photoUris[idx] : undefined,
          }));

          return {
            source: 'google-places',
            queryUsed,
            spots,
          };
        }
      }
    } catch {
      continue;
    }
  }

  // 3. Wikipedia PT GeoSearch + Tourism Search (real coordinates + Wikimedia photos, zero quota limits)
  const wikiSpots = await discoverTourismViaWikipedia({
    lat: hasCoords ? options.lat : undefined,
    lng: hasCoords ? options.lng : undefined,
    cleanQuery,
    cycleIdx,
  });
  if (wikiSpots.length > 0) {
    return {
      source: 'wikipedia',
      queryUsed,
      spots: wikiSpots,
    };
  }

  // 4. OpenStreetMap Overpass mirrors (if coords available)
  if (hasCoords) {
    const nearbyOsm = await discoverTourismViaOverpass(options.lat!, options.lng!);
    if (nearbyOsm.length > 0) {
      return {
        source: 'openstreetmap',
        queryUsed,
        spots: nearbyOsm,
      };
    }
  }

  // 5. OpenStreetMap Nominatim tourism search fallback
  const nominatimSpots = await discoverTourismViaNominatim(queryUsed);
  return {
    source: 'openstreetmap',
    queryUsed,
    spots: nominatimSpots,
  };
}
