import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  type MapCameraChangedEvent,
  type MapCameraProps,
} from '@vis.gl/react-google-maps';
import {
  Camera,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import type { CitySearchResult } from '../types/hologram';

interface GpsMapPreviewProps {
  mapsApiKey: string;
  mapsQuotaExceeded?: boolean;
  viewMode: 'gps' | 'photos';
  citySearch: CitySearchResult | null;
  userLocation: { lat: number; lng: number } | null;
  onUpdateUserLocation: (coords: { lat: number; lng: number }) => void;
  onUpdateCitySearch: (result: CitySearchResult) => void;
  onAskJhonAboutPlace?: (query: string) => void;
  onBeforePlaceSearch?: () => Promise<boolean>;
}

const DEFAULT_CENTER = { lat: -23.55052, lng: -46.633308 }; // São Paulo padrão

function MapCameraSync({
  target,
  zoom,
}: {
  target: { lat: number; lng: number } | null;
  zoom: number;
}) {
  const map = useMap();
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  useEffect(() => {
    if (map && target) {
      map.panTo(target);
      map.setZoom(zoom);
    }
  }, [map, target, zoom]);

  return null;
}

function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function GpsMapPreview({
  mapsApiKey,
  mapsQuotaExceeded = false,
  viewMode,
  citySearch,
  userLocation,
  onUpdateUserLocation,
  onUpdateCitySearch,
  onBeforePlaceSearch,
}: GpsMapPreviewProps) {
  const [searchDraft, setSearchDraft] = useState(citySearch?.query || '');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<'gps' | 'place' | null>(null);
  const [localQuotaExceeded, setLocalQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setLocalQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const effectiveQuotaExceeded = mapsQuotaExceeded || localQuotaExceeded;

  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: citySearch?.location || userLocation || DEFAULT_CENTER,
    zoom: citySearch?.location || userLocation ? 13 : 4,
  });

  useEffect(() => {
    if (citySearch?.query) {
      setSearchDraft(citySearch.query);
    }
  }, [citySearch?.query]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const requestGpsFix = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Geolocalização não suportada neste navegador.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        onUpdateUserLocation(coords);
        setCameraProps({ center: coords, zoom: 15 });
        setSelectedPin('gps');
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(
          err.code === 1
            ? 'Permita o acesso ao GPS no navegador para centralizar sua localização.'
            : 'Não foi possível obter sua localização GPS agora.',
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 },
    );
  }, [onUpdateUserLocation]);

  useEffect(() => {
    if (viewMode === 'gps' && !userLocation) {
      requestGpsFix();
    }
  }, [viewMode, userLocation, requestGpsFix]);

  const runPlacePhotoSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchDraft.trim();
    if (!q || searching) return;
    if (onBeforePlaceSearch) {
      const allowed = await onBeforePlaceSearch();
      if (!allowed) return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/places/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          lat: userLocation?.lat,
          lng: userLocation?.lng,
        }),
      });

      const data = (await res.json()) as CitySearchResult & { error?: string };
      if (res.status === 429 || data.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setSearchError('Limite diário da API Google Maps atingido.');
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao buscar fotos da cidade.');
      }

      onUpdateCitySearch(data);
      if (data.location) {
        setCameraProps({ center: data.location, zoom: 13 });
        setSelectedPin('place');
      }
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Erro ao pesquisar local no Google Maps.',
      );
    } finally {
      setSearching(false);
    }
  };

  const focusTarget =
    viewMode === 'photos' && citySearch?.location
      ? citySearch.location
      : userLocation || citySearch?.location || null;

  const distanceKm =
    userLocation && citySearch?.location
      ? haversineKm(userLocation, citySearch.location)
      : null;

  return (
    <div className="space-y-4">
      {/* Search Bar for Cities, Photos & Places */}
      <form
        onSubmit={runPlacePhotoSearch}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0b1120] p-2.5"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Buscar endereço, cidade, CEP ou coordenadas GPS..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !searchDraft.trim()}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-xs font-medium text-white transition-colors"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>{searching ? 'Buscando...' : 'Buscar GPS & Fotos'}</span>
        </button>
        <button
          type="button"
          onClick={requestGpsFix}
          disabled={gpsLoading}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-100 transition-colors"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span>{gpsLoading ? 'Localizando...' : 'Meu GPS'}</span>
        </button>
      </form>

      {gpsError && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-lg px-3 py-2">
          {gpsError}
        </p>
      )}
      {searchError && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3 py-2">
          {searchError}
        </p>
      )}

      {/* GPS Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070d1c] px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <Navigation className="w-4 h-4 text-sky-400 shrink-0" />
          {userLocation ? (
            <span className="font-mono text-sky-200">
              GPS Ativo: {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
            </span>
          ) : (
            <span className="text-slate-400">
              Clique em &ldquo;Meu GPS&rdquo; para ativar sua localização ao vivo.
            </span>
          )}
        </div>
        {distanceKm !== null && citySearch && (
          <span className="font-mono text-emerald-300">
            Distância até {citySearch.placeName}: {distanceKm.toFixed(1)} km
          </span>
        )}
      </div>

      {/* Interactive Google Map (always explicit height per CF2 + mapId DEMO_MAP_ID per CF9, with silent OSM failover on quota) */}
      {mapsApiKey && !effectiveQuotaExceeded ? (
        <div className="rounded-xl overflow-hidden border border-sky-400/25 bg-[#050811] w-full h-[350px] min-h-[340px]">
          <APIProvider
            apiKey={mapsApiKey}
            language="pt-BR"
            region="BR"
          >
            <GoogleMap
              {...cameraProps}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              onCameraChanged={handleCameraChange}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '350px' }}
            >
              <MapCameraSync
                target={focusTarget}
                zoom={focusTarget ? 13 : 4}
              />

              {userLocation && (
                <AdvancedMarker
                  position={userLocation}
                  title="Sua Localização GPS"
                  onClick={() => setSelectedPin('gps')}
                >
                  <Pin
                    background="#10b981"
                    borderColor="#047857"
                    glyphColor="#ffffff"
                  />
                </AdvancedMarker>
              )}

              {citySearch?.location && (
                <AdvancedMarker
                  position={citySearch.location}
                  title={citySearch.placeName}
                  onClick={() => setSelectedPin('place')}
                >
                  <Pin
                    background="#38bdf8"
                    borderColor="#0369a1"
                    glyphColor="#020617"
                  />
                </AdvancedMarker>
              )}

              {selectedPin === 'gps' && userLocation && (
                <InfoWindow
                  position={userLocation}
                  onCloseClick={() => setSelectedPin(null)}
                >
                  <div className="text-xs text-slate-900 font-medium p-1">
                    <strong>Você está aqui (GPS)</strong>
                    <div className="font-mono text-[11px] text-slate-600">
                      {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
                    </div>
                  </div>
                </InfoWindow>
              )}

              {selectedPin === 'place' && citySearch?.location && (
                <InfoWindow
                  position={citySearch.location}
                  onCloseClick={() => setSelectedPin(null)}
                >
                  <div className="text-xs text-slate-900 p-1 max-w-[220px]">
                    <strong>{citySearch.placeName}</strong>
                    {citySearch.formattedAddress && (
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {citySearch.formattedAddress}
                      </p>
                    )}
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div className="rounded-xl overflow-hidden border border-sky-400/25 bg-[#050811] w-full h-[350px] min-h-[340px] relative">
          {(() => {
            const center = focusTarget || DEFAULT_CENTER;
            const d = focusTarget ? 0.04 : 6.0;
            const bbox = `${(center.lng - d).toFixed(5)},${(center.lat - d).toFixed(5)},${(center.lng + d).toFixed(5)},${(center.lat + d).toFixed(5)}`;
            const osmSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${center.lat.toFixed(5)}%2C${center.lng.toFixed(5)}`;
            return (
              <iframe
                title="Mapa GPS Jhon"
                src={osmSrc}
                className="w-full h-full border-0"
                loading="lazy"
              />
            );
          })()}
        </div>
      )}

      {/* Google City / Place Photos Grid */}
      {citySearch && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-sky-400" />
                <span>{citySearch.placeName}</span>
              </h4>
              {citySearch.formattedAddress && (
                <p className="text-xs text-slate-400 mt-0.5">
                  {citySearch.formattedAddress}
                </p>
              )}
            </div>
            {citySearch.googleMapsUri && (
              <a
                href={citySearch.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-sky-200"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir no Google Maps</span>
              </a>
            )}
          </div>

          {citySearch.photos.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {citySearch.photos.map((photo, idx) => (
                <div
                  key={`${photo.photoUri}_${idx}`}
                  className="rounded-xl overflow-hidden border border-white/12 bg-[#0b1120] flex flex-col"
                >
                  <img
                    src={photo.photoUri}
                    alt={`${photo.placeName} — foto ${idx + 1}`}
                    loading="lazy"
                    className="w-full h-44 object-cover bg-slate-900"
                  />
                  <div className="p-2.5 space-y-1 text-xs">
                    <p className="font-medium text-slate-100 truncate">
                      {photo.placeName}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Foto por{' '}
                      {photo.attributionUri ? (
                        <a
                          href={photo.attributionUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-300 underline hover:text-sky-200"
                        >
                          {photo.attributionName}
                        </a>
                      ) : (
                        <span>{photo.attributionName}</span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 rounded-xl border border-white/10 bg-[#0b1120] p-3">
              Nenhuma foto pública retornada para este local, mas a localização foi marcada no mapa acima.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
