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

export function getGoogleMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

export async function searchCityPhotosAndPlace(
  query: string,
  userLatLng?: { lat: number; lng: number },
): Promise<CitySearchResult> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    throw new Error('Chave do Google Maps Platform não configurada no servidor.');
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
