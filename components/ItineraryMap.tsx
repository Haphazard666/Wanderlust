
import React, { useEffect, useRef, useState } from 'react';
import { Trip } from '../types';

declare const L: any;

const ItineraryMap: React.FC<{ trip: Trip; selectedDay: number }> = ({ trip, selectedDay }) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  const selectedDayData = trip.itinerary.find(d => d.day === selectedDay);
  const dayItems = selectedDayData ? selectedDayData.items.filter(i => i.coordinates) : [];

  const getTimeOfDay = (time: string) => {
    const hour = parseInt(time.split(':')[0]);
    const isPM = time.toLowerCase().includes('pm');
    const normalizedHour = isPM && hour !== 12 ? hour + 12 : (!isPM && hour === 12 ? 0 : hour);
    
    if (normalizedHour < 12) return 'Morning';
    if (normalizedHour < 17) return 'Afternoon';
    return 'Evening';
  };

  useEffect(() => {
    // Cleanup on unmount
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (dayItems.length === 0) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      return;
    }

    // Initialize Map if not already done
    if (mapContainerRef.current && !mapInstanceRef.current) {
      if (typeof L === 'undefined') return;

      mapInstanceRef.current = L.map(mapContainerRef.current, {
        zoomControl: false,
        attributionControl: false,
        scrollWheelZoom: false, // Prevent scrolling page from zooming map
        dragging: true,
      });

      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        subdomains: 'abcd',
        maxZoom: 20
      }).addTo(mapInstanceRef.current);
    }

    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    // Clear existing markers/layers to prevent duplicates on re-render
    map.eachLayer((layer: any) => {
        if (!layer._url) map.removeLayer(layer);
    });

    const latlngs: [number, number][] = [];
    
    // Add Markers
    dayItems.forEach((item, idx) => {
        if (item.coordinates) {
            const lat = item.coordinates.lat;
            const lng = item.coordinates.lng;
            latlngs.push([lat, lng]);

            const tod = getTimeOfDay(item.time);
            const markerColor = tod === 'Morning' ? '#f97316' : tod === 'Afternoon' ? '#6366f1' : '#94a3b8';

            const icon = L.divIcon({
                className: 'custom-marker',
                html: `<div style="background-color: ${markerColor}; width: 100%; height: 100%; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 2px solid white; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
                        <span style="color: white; font-weight: 900; font-size: 10px;">${idx + 1}</span>
                       </div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
            
            L.marker([lat, lng], { icon })
              .bindPopup(`<span class="font-bold text-xs">${item.title}</span>`)
              .addTo(map);
        }
    });

    // Draw route line
    const fetchRoute = async () => {
        if (latlngs.length < 2) return;

        // Determine profile based on trip preferences
        let profile = 'driving';
        if (trip.transportationPreferences?.includes('walking_biking')) {
            profile = 'walking';
        }

        const coords = latlngs.map(ll => `${ll[1]},${ll[0]}`).join(';');
        const url = `https://router.project-osrm.org/route/v1/${profile}/${coords}?overview=full&geometries=geojson`;

        try {
            const response = await fetch(url);
            const data = await response.json();

            if (data.code === 'Ok' && data.routes.length > 0) {
                const route = data.routes[0].geometry;
                L.geoJSON(route, {
                    style: {
                        color: '#f97316',
                        weight: 4,
                        opacity: 0.8,
                        lineCap: 'round',
                        lineJoin: 'round'
                    }
                }).addTo(map);
            } else {
                // Fallback to straight lines if OSRM fails
                L.polyline(latlngs, {
                    color: '#f97316',
                    weight: 3,
                    dashArray: '6, 6',
                    opacity: 0.7
                }).addTo(map);
            }
        } catch (e) {
            console.error("Routing error:", e);
            // Fallback to straight lines
            L.polyline(latlngs, {
                color: '#f97316',
                weight: 3,
                dashArray: '6, 6',
                opacity: 0.7
            }).addTo(map);
        }
    };

    fetchRoute();

    // Fit bounds
    if (latlngs.length > 0) {
        map.fitBounds(latlngs, { padding: [50, 50] });
    }

    // Ensure map fills container correctly
    setTimeout(() => {
      map.invalidateSize();
    }, 100);

    // Handle container resize
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    
    if (mapContainerRef.current) {
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [trip, selectedDay, dayItems.length]);

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 relative overflow-hidden">
        {dayItems.length === 0 ? (
          <div className="absolute inset-0 bg-slate-50 flex flex-col items-center justify-center text-center p-12">
            <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-slate-300 text-3xl mb-4 shadow-sm">📍</div>
            <h4 className="text-slate-600 font-black text-lg mb-1">No locations mapped</h4>
            <p className="text-sm text-slate-400 font-medium">Add specific addresses to your activities for Day {selectedDay} to see them here.</p>
          </div>
        ) : (
          <div className="w-full h-full relative">
            <div ref={mapContainerRef} className="w-full h-full bg-slate-100 z-0 relative" />
            <div className="absolute top-6 right-6 bg-white/90 backdrop-blur px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest text-slate-500 shadow-sm pointer-events-none z-10 border border-slate-100">
              Day {selectedDay} Route
            </div>
          </div>
        )}
      </div>

      {/* STATUS BAR / LEGEND */}
      <div className="bg-white border-t border-slate-100 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-lg">🗺️</span>
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Day {selectedDay} Summary</span>
          </div>
          <span className="bg-indigo-50 text-indigo-600 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest border border-indigo-100">
            {dayItems.length} Locations
          </span>
        </div>
        
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-[#f97316]" />
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Morning</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-[#6366f1]" />
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Afternoon</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-slate-400" />
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Evening</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ItineraryMap;
