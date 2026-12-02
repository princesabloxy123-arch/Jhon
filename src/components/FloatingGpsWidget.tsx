import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  CitySearchResult,
  TourismDiscoveryResult,
  TouristSpotItem,
} from '../types/hologram';
import { Mini3DGpsTourismCanvas } from './Mini3DGpsTourismCanvas';

interface FloatingGpsWidgetProps {
  hidden?: boolean;
  userLocation: { lat: number; lng: number } | null;
  citySearch: CitySearchResult | null;
  onUpdateUserLocation: (coords: { lat: number; lng: number }) => void;
  onUpdateCitySearch: (result: CitySearchResult) => void;
  onOpenGpsTab: () => void;
  onAskJhonAboutSpot?: (spot: TouristSpotItem) => void;
  onBeforePlaceSearch?: () => Promise<boolean>;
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

export function FloatingGpsWidget({
  hidden = false,
  userLocation,
  citySearch,
  onUpdateUserLocation,
  onUpdateCitySearch,
  onOpenGpsTab,
  onAskJhonAboutSpot,
  onBeforePlaceSearch,
}: FloatingGpsWidgetProps) {
  const [expanded, setExpanded] = useState(true);
  const [spots, setSpots] = useState<TouristSpotItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [customRegionQuery, setCustomRegionQuery] = useState<string>('');
  const [discovering, setDiscovering] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [queryLabel, setQueryLabel] = useState<string>('Buscando turismo ao vivo...');
  const cycleCountRef = useRef(0);

  const fetchTourismSpots = useCallback(
    async (opts?: {
      lat?: number;
      lng?: number;
      regionQuery?: string;
      advanceCycle?: boolean;
    }) => {
      if (opts?.advanceCycle) {
        cycleCountRef.current += 1;
      }
      setDiscovering(true);
      setStatusError(null);
      try {
        const res = await fetch('/api/places/tourism', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lat: opts?.lat,
            lng: opts?.lng,
            query: opts?.regionQuery || undefined,
            cycle: cycleCountRef.current,
          }),
        });
        const data = (await res.json()) as TourismDiscoveryResult & { error?: string };
        if (res.status === 429 || data.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setStatusError('Limite diário do mapa atingido.');
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao buscar pontos turísticos.');
        }
        setQueryLabel(data.queryUsed || 'Pontos turísticos');
        if (Array.isArray(data.spots) && data.spots.length > 0) {
          setSpots(data.spots);
          setActiveIndex(0);
        }
      } catch {
        setStatusError('Aguardando conexão para renovar pontos turísticos.');
      } finally {
        setDiscovering(false);
      }
    },
    [],
  );

  // Initial silent geolocation attempt + continuous tourist spot discovery
  useEffect(() => {
    if (hidden) return;
    let cancelled = false;

    const initialTarget = citySearch?.location || userLocation;
    if (initialTarget) {
      void fetchTourismSpots({
        lat: initialTarget.lat,
        lng: initialTarget.lng,
        regionQuery: customRegionQuery || citySearch?.placeName,
      });
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          const coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          onUpdateUserLocation(coords);
          void fetchTourismSpots({ lat: coords.lat, lng: coords.lng });
        },
        () => {
          if (!cancelled) {
            void fetchTourismSpots({ advanceCycle: true });
          }
        },
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 },
      );
    } else {
      void fetchTourismSpots({ advanceCycle: true });
    }

    return () => {
      cancelled = true;
    };
  }, [
    hidden,
    citySearch?.location,
    citySearch?.placeName,
    userLocation,
    customRegionQuery,
    fetchTourismSpots,
    onUpdateUserLocation,
  ]);

  // Continuous background discovery refresh every 45s while open
  useEffect(() => {
    if (hidden || !expanded) return;
    const refreshTimer = window.setInterval(() => {
      const target = citySearch?.location || userLocation;
      void fetchTourismSpots({
        lat: target?.lat,
        lng: target?.lng,
        regionQuery: customRegionQuery || citySearch?.placeName,
        advanceCycle: true,
      });
    }, 45000);
    return () => window.clearInterval(refreshTimer);
  }, [
    hidden,
    expanded,
    citySearch?.location,
    citySearch?.placeName,
    userLocation,
    customRegionQuery,
    fetchTourismSpots,
  ]);

  // Rotate featured tourist attraction every 8s on the 3D globe
  useEffect(() => {
    if (hidden || !expanded || spots.length <= 1) return;
    const rotateTimer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % spots.length);
    }, 8000);
    return () => window.clearInterval(rotateTimer);
  }, [hidden, expanded, spots.length]);

  if (hidden) return null;

  const activeSpot = spots[activeIndex] ?? null;

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setStatusError('GPS não suportado neste navegador.');
      return;
    }
    setLocating(true);
    setStatusError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCustomRegionQuery('');
        onUpdateUserLocation(coords);
        setLocating(false);
        void fetchTourismSpots({ lat: coords.lat, lng: coords.lng });
      },
      (err) => {
        setLocating(false);
        setStatusError(
          err.code === 1
            ? 'Permita acesso ao GPS no navegador.'
            : 'Não foi possível ler seu GPS agora.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  };

  const handleQuickSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || searching) return;

    if (onBeforePlaceSearch) {
      const allowed = await onBeforePlaceSearch();
      if (!allowed) return;
    }

    setSearching(true);
    setStatusError(null);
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
        setStatusError('Limite diário do mapa atingido.');
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || 'Local não encontrado.');
      }
      setCustomRegionQuery(q);
      onUpdateCitySearch(data);
      setQuery('');
      await fetchTourismSpots({
        lat: data.location?.lat,
        lng: data.location?.lng,
        regionQuery: data.placeName || q,
      });
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Erro ao buscar ponto turístico.',
      );
    } finally {
      setSearching(false);
    }
  };

  const handleFocusSpotOnFullMap = (spot: TouristSpotItem) => {
    onUpdateCitySearch({
      query: spot.name,
      placeName: spot.name,
      formattedAddress: spot.address,
      location: spot.location,
      googleMapsUri: spot.googleMapsUri,
      photos: spot.photoUri
        ? [
            {
              photoUri: spot.photoUri,
              placeName: spot.name,
              formattedAddress: spot.address,
              googleMapsUri: spot.googleMapsUri,
              attributionName: 'Google Maps',
              attributionUri: spot.googleMapsUri,
            },
          ]
        : [],
    });
    onOpenGpsTab();
  };

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label="Abrir GPS 3D de turismo"
        className="fixed bottom-0.5 right-1.5 sm:bottom-1 sm:right-3 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#060c1a]/95 hover:bg-emerald-500/20 border border-emerald-400/45 text-xs font-medium text-emerald-100 shadow-[0_0_22px_rgba(16,185,129,0.28)] transition-colors"
      >
        <Compass className="w-4 h-4 text-emerald-300" aria-hidden="true" />
        <span>GPS 3D • Turismo</span>
      </button>
    );
  }

  const distanceKm =
    userLocation && activeSpot
      ? haversineKm(userLocation, activeSpot.location)
      : null;

  return (
    <aside
      aria-label="GPS 3D de Pontos Turísticos no Rodapé"
      className="fixed bottom-0.5 right-1.5 sm:bottom-1 sm:right-3 z-20 w-[248px] sm:w-[288px] flex flex-col rounded-2xl bg-[#060c1a]/95 border border-emerald-400/35 shadow-[0_0_28px_rgba(16,185,129,0.22)] overflow-hidden text-left"
    >
      {/* Compact Header (No backdrop-blur and no pulsating dots over WebGL) */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-white/10 bg-[#040814]">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-semibold text-emerald-200">
          <Compass className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span className="truncate">GPS 3D • Pontos Turísticos</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const target = citySearch?.location || userLocation;
              void fetchTourismSpots({
                lat: target?.lat,
                lng: target?.lng,
                regionQuery: customRegionQuery || undefined,
                advanceCycle: true,
              });
            }}
            disabled={discovering}
            title="Buscar novos pontos turísticos"
            aria-label="Buscar novos pontos turísticos"
            className="p-1 rounded-md text-emerald-300 hover:text-white hover:bg-white/10 disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`w-3 h-3 ${discovering ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={onOpenGpsTab}
            title="Abrir mapa completo"
            aria-label="Abrir mapa GPS completo"
            className="p-1 rounded-md text-sky-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            title="Recolher GPS 3D"
            aria-label="Recolher GPS 3D"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Minimize2 className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Interactive 3D Three.js Earth & Tourism Beacons */}
      <div className="relative border-b border-white/10">
        <Mini3DGpsTourismCanvas
          spots={spots}
          activeIndex={activeIndex}
          userLocation={userLocation}
          onSelectSpot={(idx) => setActiveIndex(idx)}
        />

        {/* Static crisp 3D HUD status label at top-left of viewport */}
        <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded bg-[#040814]/90 border border-sky-400/30 text-[9px] font-medium text-sky-200 max-w-[180px] truncate">
          {discovering ? 'Buscando turismo...' : queryLabel}
        </div>

        {/* My GPS quick trigger pinned neatly inside bottom-right of 3D view */}
        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          title="Centralizar no meu GPS atual"
          className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#040814]/90 hover:bg-emerald-500/25 border border-emerald-400/45 text-[10px] font-semibold text-emerald-100 transition-colors"
        >
          <LocateFixed className="w-3 h-3 text-emerald-300" aria-hidden="true" />
          <span>{locating ? 'GPS...' : 'Meu GPS'}</span>
        </button>
      </div>

      {/* Active Tourist Spot Card + Search */}
      <div className="p-2 space-y-1.5 bg-[#060c1a]">
        {activeSpot ? (
          <div className="rounded-xl border border-amber-400/30 bg-[#0b1326] p-1.5 space-y-1">
            <div className="flex items-start gap-2">
              {activeSpot.photoUri ? (
                <img
                  src={activeSpot.photoUri}
                  alt={activeSpot.name}
                  className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0"
                  loading="lazy"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-amber-300" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] font-semibold uppercase tracking-wide text-amber-300 truncate">
                    {activeSpot.category}
                  </span>
                  {spots.length > 1 && (
                    <span className="text-[9px] font-mono text-slate-400 shrink-0">
                      {activeIndex + 1}/{spots.length}
                    </span>
                  )}
                </div>
                <h4 className="text-[11px] font-semibold text-white truncate">
                  {activeSpot.name}
                </h4>
                <p className="text-[10px] text-slate-300 truncate">
                  {distanceKm !== null
                    ? `${distanceKm.toFixed(1)} km • ${activeSpot.address}`
                    : activeSpot.address ||
                      `${activeSpot.location.lat.toFixed(3)}, ${activeSpot.location.lng.toFixed(3)}`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1 pt-0.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex((prev) => (prev - 1 + spots.length) % spots.length)
                  }
                  disabled={spots.length <= 1}
                  aria-label="Ponto turístico anterior"
                  className="p-1 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-35 text-slate-300"
                >
                  <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex((prev) => (prev + 1) % spots.length)
                  }
                  disabled={spots.length <= 1}
                  aria-label="Próximo ponto turístico"
                  className="p-1 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-35 text-slate-300"
                >
                  <ChevronRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleFocusSpotOnFullMap(activeSpot)}
                  className="px-2 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[10px] font-semibold text-emerald-100 transition-colors"
                >
                  Ver Mapa
                </button>
                {onAskJhonAboutSpot && (
                  <button
                    type="button"
                    onClick={() => onAskJhonAboutSpot(activeSpot)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-[10px] font-semibold text-sky-100 transition-colors"
                  >
                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Guia</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-[#0b1326] px-2.5 py-2 text-[10px] text-slate-300">
            {discovering
              ? 'Escaneando pontos turísticos no globo 3D...'
              : 'Toque em Meu GPS ou digite uma cidade para explorar turismo.'}
          </div>
        )}

        <form onSubmit={handleQuickSearch} className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search
              className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setStatusError(null);
              }}
              placeholder="Cidade, turismo ou GPS..."
              className="w-full h-7 pl-7 pr-2 rounded-lg bg-[#040814] border border-white/15 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/60"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="h-7 px-2.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-[11px] font-semibold text-white transition-colors"
          >
            {searching ? '...' : 'Ir'}
          </button>
        </form>

        {statusError && (
          <p className="text-[10px] text-amber-300 leading-snug">{statusError}</p>
        )}
      </div>
    </aside>
  );
}
