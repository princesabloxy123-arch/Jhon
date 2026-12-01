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

export function getDedicatedGpsApiToken(): string {
  return (
    process.env.GPS_API_TOKEN ||
    process.env.GPS_API_KEY ||
    process.env.GOOGLE_GPS_API_KEY ||
    process.env.VITE_GPS_API_KEY ||
    ''
  ).trim();
}

export function getGoogleMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    getDedicatedGpsApiToken()
  ).trim();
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

async function searchViaOpenStreetMapGps(
  query: string,
): Promise<CitySearchResult | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&accept-language=pt-BR&q=${encodeURIComponent(
      query.trim().slice(0, 200),
    )}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'JhonHologramAI/1.0 (GPS Search)',
      },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
    }>;
    const primary = rows[0];
    if (!primary || !primary.lat || !primary.lon) return null;
    const lat = Number(primary.lat);
    const lng = Number(primary.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return {
      query,
      placeName: primary.name || query,
      formattedAddress: primary.display_name || '',
      location: { lat, lng },
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      photos: [],
    };
  } catch {
    return null;
  }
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

  // Optional dedicated external GPS API URL + Token (if configured on Vercel)
  const customGpsUrl = process.env.GPS_API_URL?.trim();
  const dedicatedGpsToken = getDedicatedGpsApiToken();
  if (customGpsUrl && dedicatedGpsToken) {
    try {
      const gpsRes = await fetch(customGpsUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dedicatedGpsToken}`,
          'x-api-key': dedicatedGpsToken,
        },
        body: JSON.stringify({
          query: query.trim().slice(0, 200),
          lat: userLatLng?.lat,
          lng: userLatLng?.lng,
          language: 'pt-BR',
        }),
      });
      if (gpsRes.ok) {
        const gpsJson = (await gpsRes.json()) as {
          placeName?: string;
          formattedAddress?: string;
          lat?: number;
          lng?: number;
          location?: { lat?: number; lng?: number };
          googleMapsUri?: string;
          photos?: CityPhotoItem[];
        };
        const rLat =
          typeof gpsJson.location?.lat === 'number'
            ? gpsJson.location.lat
            : typeof gpsJson.lat === 'number'
              ? gpsJson.lat
              : null;
        const rLng =
          typeof gpsJson.location?.lng === 'number'
            ? gpsJson.location.lng
            : typeof gpsJson.lng === 'number'
              ? gpsJson.lng
              : null;
        if (rLat !== null && rLng !== null) {
          return {
            query,
            placeName: gpsJson.placeName || query,
            formattedAddress: gpsJson.formattedAddress || '',
            location: { lat: rLat, lng: rLng },
            googleMapsUri:
              gpsJson.googleMapsUri ||
              `https://www.google.com/maps/search/?api=1&query=${rLat},${rLng}`,
            photos: Array.isArray(gpsJson.photos) ? gpsJson.photos : [],
          };
        }
      }
    } catch {
      // Continue to Google Places / OSM GPS fallback
    }
  }

  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    const osmFallback = await searchViaOpenStreetMapGps(query);
    if (osmFallback) return osmFallback;
    throw new Error(
      'Chave de GPS/Google Maps não configurada e local não encontrado.',
    );
  }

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
    const osmFallback = await searchViaOpenStreetMapGps(query);
    if (osmFallback) return osmFallback;
    return {
      query,
      placeName: query,
      formattedAddress: '',
      location: null,
      googleMapsUri: '',
      photos: [],
      quotaExceeded: true,
    };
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
    const osmFallback = await searchViaOpenStreetMapGps(query);
    if (osmFallback) return osmFallback;
    if (json?.error?.status === 'RESOURCE_EXHAUSTED') {
      return {
        query,
        placeName: query,
        formattedAddress: '',
        location: null,
        googleMapsUri: '',
        photos: [],
        quotaExceeded: true,
      };
    }
    throw new Error(
      json?.error?.message || `Places API retornou status ${res.status}`,
    );
  }

  const places = json.places ?? [];
  const primary = places[0];
  if (!primary) {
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
}
