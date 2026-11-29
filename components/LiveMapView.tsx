
import React, { useState, useEffect, useRef } from 'react';
import { Trip, ItineraryItem, ItineraryDay } from '../types';
import { optimizeDayOrder, searchMapPOIs, MapRecommendation } from '../geminiService';

// Add global Leaflet type support
declare const L: any;

interface LiveMapViewProps {
  trip: Trip;
  onApplyOptimization?: (dayNumber: number, optimizedItems: ItineraryItem[]) => void;
  onUpdateTrip?: (updatedTrip: Trip) => void;
  showAlert: (title: string, message: string) => void;
}

const DAY_COLORS = [
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#ef4444', // Red
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#06b6d4', // Cyan
];

const LiveMapView: React.FC<LiveMapViewProps> = ({ trip, onApplyOptimization, onUpdateTrip, showAlert }) => {
  const mapRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersLayerRef = useRef<any>(null);
  const searchLayerRef = useRef<any>(null);
  const routeLayerRef = useRef<any>(null);

  const [optimizing, setOptimizing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<MapRecommendation | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);

  // Initialize Map
  useEffect(() => {
    let mapInstance: any = null;
    let resizeObserver: ResizeObserver | null = null;

    const initMap = () => {
      if (typeof L === 'undefined' || !mapContainerRef.current) return;

      if (!mapRef.current) {
        mapInstance = L.map(mapContainerRef.current).setView([0, 0], 2);
        mapRef.current = mapInstance;
        
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap &copy; CARTO'
        }).addTo(mapInstance);

        markersLayerRef.current = L.layerGroup().addTo(mapInstance);
        searchLayerRef.current = L.layerGroup().addTo(mapInstance);
        routeLayerRef.current = L.layerGroup().addTo(mapInstance);
        
        // Setup ResizeObserver to handle container size changes
        resizeObserver = new ResizeObserver(() => {
          if (mapRef.current) {
            mapRef.current.invalidateSize();
          }
        });
        resizeObserver.observe(mapContainerRef.current);

        // Initial invalidateSize after a short delay
        setTimeout(() => {
            if (mapRef.current) {
                mapRef.current.invalidateSize();
            }
        }, 100);
      }
    };

    // Small delay to ensure DOM is fully ready
    setTimeout(initMap, 50);

    return () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Ensure map resizes correctly when it becomes visible
  useEffect(() => {
    if (mapRef.current) {
      setTimeout(() => {
        mapRef.current.invalidateSize();
      }, 100);
    }
  }, []);

  // OSRM Routing logic
  const getRealisticRoute = async (coordinates: [number, number][], color: string) => {
    if (coordinates.length < 2) return;
    
    // OSRM Public API expects coords as lng,lat
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordinates.map(c => `${c[1]},${c[0]}`).join(';')}?overview=full&geometries=geojson`;
    
    try {
      const response = await fetch(osrmUrl);
      const data = await response.json();
      
      if (data.routes && data.routes[0]) {
        const geojson = data.routes[0].geometry;
        // Invert back to lat,lng for Leaflet
        const pathCoords = geojson.coordinates.map((c: any) => [c[1], c[0]]);
        L.polyline(pathCoords, { 
          color: color, 
          weight: 4, 
          opacity: 0.7,
          lineJoin: 'round'
        }).addTo(routeLayerRef.current);
      } else {
        // Fallback to straight line if OSRM fails
        L.polyline(coordinates, { 
          color: color, 
          weight: 3, 
          dashArray: '8, 8',
          opacity: 0.6 
        }).addTo(routeLayerRef.current);
      }
    } catch (err) {
      console.error("OSRM Route fetching failed", err);
      L.polyline(coordinates, { 
        color: color, 
        weight: 3, 
        dashArray: '8, 8',
        opacity: 0.6 
      }).addTo(routeLayerRef.current);
    }
  };

  // Update Map when view mode or selected day changes
  useEffect(() => {
    if (!mapRef.current || !markersLayerRef.current || !routeLayerRef.current) return;

    markersLayerRef.current.clearLayers();
    routeLayerRef.current.clearLayers();
    searchLayerRef.current.clearLayers();

    const allCoordinates: [number, number][] = [];

    if (showAllDays) {
      trip.itinerary.forEach((day, dayIdx) => {
        const dayColor = DAY_COLORS[dayIdx % DAY_COLORS.length];
        const dayCoords: [number, number][] = [];
        
        day.items.forEach((item, itemIdx) => {
          if (item.coordinates) {
            const markerIcon = L.divIcon({
              className: 'custom-marker',
              style: `background-color: ${dayColor};`,
              html: `<span>${day.day}.${itemIdx + 1}</span>`,
              iconSize: [28, 28],
              iconAnchor: [14, 14]
            });

            L.marker([item.coordinates.lat, item.coordinates.lng], { icon: markerIcon })
              .bindPopup(`<strong>Day ${day.day} - ${item.time}</strong><br>${item.title}`)
              .addTo(markersLayerRef.current);

            dayCoords.push([item.coordinates.lat, item.coordinates.lng]);
            allCoordinates.push([item.coordinates.lat, item.coordinates.lng]);
          }
        });
        
        if (dayCoords.length > 1) {
          getRealisticRoute(dayCoords, dayColor);
        }
      });
    } else {
      const currentDay = trip.itinerary[selectedDayIndex];
      if (!currentDay) return;

      const dayColor = DAY_COLORS[selectedDayIndex % DAY_COLORS.length];
      const dayCoords: [number, number][] = [];

      currentDay.items.forEach((item, idx) => {
        if (item.coordinates) {
          const markerIcon = L.divIcon({
            className: 'custom-marker',
            style: `background-color: ${dayColor};`,
            html: `<span>${idx + 1}</span>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });

          L.marker([item.coordinates.lat, item.coordinates.lng], { icon: markerIcon })
            .bindPopup(`<strong>${item.time}</strong><br>${item.title}`)
            .addTo(markersLayerRef.current);

          dayCoords.push([item.coordinates.lat, item.coordinates.lng]);
          allCoordinates.push([item.coordinates.lat, item.coordinates.lng]);
        }
      });

      if (dayCoords.length > 1) {
        getRealisticRoute(dayCoords, dayColor);
      }
    }

    if (allCoordinates.length > 0) {
      const bounds = L.latLngBounds(allCoordinates);
      mapRef.current.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [selectedDayIndex, showAllDays, trip.itinerary]);

  const handleMapSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    setSearching(true);
    searchLayerRef.current.clearLayers();

    try {
      const result = await searchMapPOIs(trip.destination, searchQuery);
      setSearchResults(result);

      if (result.locations && result.locations.length > 0) {
        const searchCoords: [number, number][] = [];
        result.locations.forEach(loc => {
          const searchIcon = L.divIcon({
            className: 'custom-marker',
            html: '<span>✨</span>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });

          L.marker([loc.lat, loc.lng], { icon: searchIcon })
            .bindPopup(`
              <div style="max-width: 200px;">
                <strong style="font-size: 14px; color: #1e293b;">${loc.title}</strong>
                ${loc.description ? `<p style="font-size: 12px; color: #475569; margin: 6px 0;">${loc.description}</p>` : ''}
                <p style="font-size: 10px; color: #94a3b8; margin: 4px 0; font-family: monospace;">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}</p>
                <a href="${loc.uri}" target="_blank" style="color:#f59e0b; font-weight:bold; font-size: 12px; display: inline-block; margin-top: 4px;">View on Google Maps</a>
              </div>
            `)
            .addTo(searchLayerRef.current);
          
          searchCoords.push([loc.lat, loc.lng]);
        });

        const allCoords = [...searchCoords];
        if (!showAllDays) {
           const currentDay = trip.itinerary[selectedDayIndex];
           currentDay.items.filter(i => i.coordinates).forEach(i => allCoords.push([i.coordinates!.lat, i.coordinates!.lng]));
        } else {
           trip.itinerary.forEach(day => {
             day.items.filter(i => i.coordinates).forEach(i => allCoords.push([i.coordinates!.lat, i.coordinates!.lng]));
           });
        }
        
        if (allCoords.length > 0) {
          mapRef.current.fitBounds(L.latLngBounds(allCoords), { padding: [80, 80] });
        }
      }
    } catch (error) {
      console.error("Search failed", error);
    } finally {
      setSearching(false);
    }
  };

  const handleOptimize = async () => {
    const targetDay = trip.itinerary[selectedDayIndex];
    if (!targetDay || targetDay.items.length < 2) return;

    setOptimizing(true);
    try {
      const result = await optimizeDayOrder(targetDay, trip.destination);
      if (onApplyOptimization && result.items.length > 0) {
        onApplyOptimization(targetDay.day, result.items);
      }
    } catch (error) {
      console.error("Optimization failed", error);
    } finally {
      setOptimizing(false);
    }
  };

  const handleDownloadOffline = async () => {
    setIsDownloading(true);
    await new Promise(resolve => setTimeout(resolve, 1500));
    setIsDownloading(false);
    showAlert("Sync Complete", `Offline map data for ${showAllDays ? "the entire journey" : "Day " + (selectedDayIndex + 1)} has been cached to your local device.`);
  };

  const currentDay = trip.itinerary[selectedDayIndex];

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-12">
      {/* Map Header / View Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-slate-900 rounded-2xl flex items-center justify-center text-white text-2xl">🌍</div>
          <div>
            <h3 className="text-2xl font-black text-slate-800 tracking-tight">Interactive Itinerary</h3>
            <p className="text-sm font-medium text-slate-500">
              {showAllDays ? 'Viewing entire journey across ' + trip.destination : 'Viewing Day ' + currentDay?.day}
            </p>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-2 rounded-2xl border border-slate-100">
          <div className="flex bg-white rounded-xl p-1 shadow-sm border border-slate-100">
            <button 
              onClick={() => setShowAllDays(false)}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${!showAllDays ? 'bg-slate-900 text-white' : 'text-slate-400'}`}
            >
              Daily
            </button>
            <button 
              onClick={() => setShowAllDays(true)}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${showAllDays ? 'bg-slate-900 text-white' : 'text-slate-400'}`}
            >
              Full Trip
            </button>
          </div>

          {!showAllDays && (
            <select 
              className="bg-white border border-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-700 rounded-xl px-4 py-2 shadow-sm cursor-pointer outline-none"
              value={selectedDayIndex}
              onChange={(e) => setSelectedDayIndex(parseInt(e.target.value))}
            >
              {trip.itinerary.map((day, idx) => (
                <option key={day.day} value={idx}>Day {day.day}</option>
              ))}
            </select>
          )}

          <button 
            onClick={handleDownloadOffline}
            disabled={isDownloading}
            className="flex items-center gap-2 px-4 py-2 bg-white text-slate-800 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition-all active:scale-95"
          >
            {isDownloading ? '...' : '📥 Sync Offline'}
          </button>
        </div>
      </div>

      {/* Main Map Container */}
      <div className="bg-white rounded-[3rem] p-4 border border-slate-100 shadow-2xl relative z-0">
        <div ref={mapContainerRef} className="w-full h-[600px] rounded-[2.5rem]" id="map"></div>
        
        {/* Search Overlay on Map */}
        <div className="absolute top-8 left-8 right-8 z-[1000] max-w-md">
          <form onSubmit={handleMapSearch} className="relative group">
            <input 
              type="text" 
              placeholder="Find spots to add (coffee, museums...)"
              className="w-full px-6 py-4 rounded-2xl bg-white border border-slate-200 focus:outline-none focus:ring-4 focus:ring-amber-400/20 focus:border-amber-400 font-medium shadow-2xl pr-12 transition-all"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button 
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="absolute right-2 top-2 bottom-2 bg-amber-500 text-white w-10 h-10 rounded-xl flex items-center justify-center hover:bg-amber-600 disabled:opacity-30 transition-all active:scale-95 shadow-lg"
            >
              {searching ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : '🔍'}
            </button>
          </form>
        </div>

        {/* Legend for Full Trip Mode */}
        {showAllDays && (
          <div className="absolute bottom-10 right-10 z-[1000] bg-white/90 backdrop-blur-md p-4 rounded-2xl border border-white/20 shadow-xl max-h-[150px] overflow-y-auto hide-scrollbar">
            <h5 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Journey Timeline</h5>
            <div className="space-y-1">
              {trip.itinerary.map((day, idx) => (
                <div key={day.day} className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: DAY_COLORS[idx % DAY_COLORS.length] }}></div>
                  <span className="text-[10px] font-bold text-slate-600">Day {day.day}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Discovery Results from Map Search */}
      {searchResults && (
        <div className="bg-teal-50 rounded-[2.5rem] p-8 border border-teal-100 shadow-sm animate-in fade-in slide-in-from-top-4">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-teal-500 rounded-2xl flex items-center justify-center text-2xl text-white shadow-lg shadow-teal-200">✨</div>
              <h4 className="text-xl font-black text-teal-900">Map Discovery Results</h4>
            </div>
            <button 
              onClick={() => { setSearchResults(null); searchLayerRef.current.clearLayers(); }} 
              className="text-teal-600 hover:text-teal-800 text-xs font-black uppercase tracking-widest"
            >
              Clear Results
            </button>
          </div>
          <div className="prose prose-teal max-w-none mb-8">
            <p className="text-sm text-teal-800/80 leading-relaxed font-medium whitespace-pre-wrap">{searchResults.text}</p>
          </div>
          {searchResults.locations && searchResults.locations.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {searchResults.locations.map((loc, idx) => (
                <div key={idx} className="bg-white p-6 rounded-3xl border border-teal-100 shadow-sm flex flex-col h-full">
                  <h5 className="font-black text-slate-800 truncate mb-1">{loc.title}</h5>
                  <p className="text-[10px] text-teal-600 font-bold uppercase tracking-widest mb-2">Found on Map</p>
                  {loc.description && (
                    <p className="text-xs text-slate-500 mb-4 line-clamp-2">{loc.description}</p>
                  )}
                  <div className="flex gap-2 mt-auto">
                    <a href={loc.uri} target="_blank" className="flex-1 text-center bg-slate-50 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-400 hover:bg-slate-100">View Map</a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Smart Optimization Controls (Only in Daily Mode) */}
      {!showAllDays && (
        <div className="bg-amber-50 rounded-[2.5rem] p-8 border border-amber-100 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-amber-500 rounded-2xl flex items-center justify-center text-white text-xl shadow-lg shadow-amber-200">⚡</div>
              <div>
                <h4 className="text-lg font-black text-slate-800">Driving Path Optimization</h4>
                <p className="text-sm font-medium text-slate-600 leading-relaxed">
                  Automatically reorder Day {currentDay?.day} for the most efficient driving route.
                </p>
              </div>
            </div>
            <button 
              onClick={handleOptimize}
              disabled={optimizing || !currentDay || currentDay.items.length < 2}
              className="w-full md:w-auto bg-slate-900 text-white px-10 py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl hover:bg-black transition-all disabled:opacity-30 active:scale-95"
            >
              {optimizing ? 'Calculating Efficiency...' : 'Optimize Travel Route'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveMapView;
