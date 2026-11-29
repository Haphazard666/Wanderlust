
import React, { useState, useEffect } from 'react';
import { getLocalRecommendations, searchDestinationInfo, MapRecommendation } from '../geminiService';
import { Trip, ItineraryItem } from '../types';
import { PlaceImage } from './PlaceImage';

interface NearbySuggestionsProps {
  destination: string;
  trip?: Trip;
  onAddItem?: (dayNumber: number, item: Omit<ItineraryItem, 'id'>) => void;
  showAlert: (title: string, message: string) => void;
}

const NearbySuggestions: React.FC<NearbySuggestionsProps> = ({ destination, trip, onAddItem, showAlert }) => {
  const [loading, setLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<MapRecommendation | null>(null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | undefined>();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setCoords({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error) => console.debug("Geolocation not available", error)
      );
    }
  }, []);

  const fetchSuggestions = async (type: string, customQuery?: string) => {
    setLoading(true);
    setActiveCategory(customQuery ? null : type);
    try {
      let result;
      if (customQuery) {
        result = await searchDestinationInfo(destination, customQuery);
      } else if (type === 'Trending & Events') {
        result = await searchDestinationInfo(destination, "current events, festivals, and trending locations");
      } else {
        result = await getLocalRecommendations(destination, type, coords);
      }
      setRecommendation(result);
    } catch (error) {
      console.error("Failed to get recommendations", error);
      showAlert("Discovery Failed", "Gemini was unable to fetch local data at this moment. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    fetchSuggestions('', searchQuery);
  };

  const handleAddToTrip = (loc: any) => {
    if (!onAddItem) return;
    
    // Map discovery category to ItineraryItem category
    let itemCategory: ItineraryItem['category'] = 'activity';
    
    const categoryLower = (activeCategory || searchQuery || '').toLowerCase();
    
    if (categoryLower.includes('restaurant') || categoryLower.includes('food') || categoryLower.includes('dining') || categoryLower.includes('eat')) {
      itemCategory = 'dining';
    } else if (categoryLower.includes('photo') || categoryLower.includes('view') || categoryLower.includes('scenic') || categoryLower.includes('spot')) {
      itemCategory = 'leisure';
    } else if (categoryLower.includes('event') || categoryLower.includes('festival') || categoryLower.includes('trending')) {
      itemCategory = 'activity';
    } else if (categoryLower.includes('market') || categoryLower.includes('shop')) {
      itemCategory = 'market';
    } else if (categoryLower.includes('hotel') || categoryLower.includes('stay') || categoryLower.includes('accommodation')) {
      itemCategory = 'accommodation';
    } else if (categoryLower.includes('transport') || categoryLower.includes('train') || categoryLower.includes('bus') || categoryLower.includes('flight')) {
      itemCategory = 'transport';
    }

    // Ensure coordinates are valid numbers if they exist (handle both lat/lng and latitude/longitude)
    const rawLat = loc.lat ?? loc.latitude;
    const rawLng = loc.lng ?? loc.longitude;
    
    const lat = rawLat !== undefined ? Number(rawLat) : undefined;
    const lng = rawLng !== undefined ? Number(rawLng) : undefined;
    const hasValidCoords = lat !== undefined && !isNaN(lat) && lng !== undefined && !isNaN(lng);

    onAddItem(selectedDay, {
      title: loc.title || "Selected Location",
      description: loc.description || `Recommended spot in ${destination}.`,
      location: loc.title || destination,
      time: "TBD",
      category: itemCategory,
      coordinates: hasValidCoords ? { lat: lat!, lng: lng! } : undefined
    });
  };

  return (
    <div className="mt-8 bg-white rounded-[2.5rem] border border-amber-100 p-8 shadow-sm shadow-amber-50">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <h3 className="text-2xl font-black text-slate-800 flex items-center gap-3">
            <span className="text-3xl">✨</span> Local Discovery Hub
          </h3>
          <p className="text-sm font-medium text-slate-500">Live data from Google Maps & Search Grounding</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <form onSubmit={handleSearch} className="relative flex-1 min-w-[200px]">
            <input 
              type="text" 
              placeholder="Search for anything..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400/20 focus:border-amber-400 transition-all"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
          </form>
          {trip && (
            <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-100">
               <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Add to Day:</label>
               <select 
                className="bg-transparent border-none text-xs font-black focus:ring-0 cursor-pointer"
                value={selectedDay}
                onChange={(e) => setSelectedDay(parseInt(e.target.value))}
               >
                 {trip.itinerary.map(d => <option key={d.day} value={d.day}>{d.day}</option>)}
               </select>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {['Restaurants', 'Photo Spots', 'Trending & Events'].map((category) => (
              <button
                key={category}
                onClick={() => fetchSuggestions(category)}
                disabled={loading}
                className={`px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-widest border transition-all disabled:opacity-50 ${
                  activeCategory === category 
                  ? 'bg-amber-500 border-amber-500 text-white shadow-lg shadow-amber-100' 
                  : 'border-slate-100 bg-slate-50 text-slate-500 hover:border-amber-400 hover:text-amber-600'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && (
        <div className="py-20 flex flex-col items-center justify-center space-y-6">
          <div className="w-12 h-12 border-4 border-amber-100 border-t-amber-500 rounded-full animate-spin" />
          <div className="text-center">
            <p className="text-lg font-black text-slate-800 animate-pulse">Consulting the Oracle...</p>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Grounding search results via Gemini 3</p>
          </div>
        </div>
      )}

      {!loading && recommendation && (
        <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-500">
          <div className="prose prose-slate max-w-none">
            <div className="text-slate-600 leading-relaxed font-medium whitespace-pre-wrap">
              {recommendation.text}
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recommendation.locations?.map((loc, idx) => (
              <div key={idx} className="bg-slate-50 p-6 rounded-[2rem] border border-slate-100 hover:shadow-md transition-all flex flex-col">
                <div className="w-full h-32 rounded-xl overflow-hidden bg-slate-200 mb-4 shadow-inner">
                  <PlaceImage 
                    title={loc.title}
                    location={destination}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <h4 className="font-black text-slate-800 mb-2 truncate">{loc.title}</h4>
                <p className="text-xs text-slate-500 font-medium mb-4 line-clamp-2 h-8">{loc.description || "Local recommendation."}</p>
                <div className="flex flex-wrap gap-2 mt-auto">
                  <a href={loc.uri} target="_blank" className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:bg-slate-100">Maps</a>
                  {onAddItem && (
                    <button 
                      onClick={() => handleAddToTrip(loc)}
                      className="bg-amber-500 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-amber-600 shadow-sm"
                    >
                      + Add to Day {selectedDay}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && !recommendation && (
        <div className="text-center py-16 bg-slate-50 rounded-[2rem] border-2 border-dashed border-slate-200">
          <p className="text-slate-400 font-bold">Pick a category to scan {destination} for real-time secrets</p>
          <div className="mt-4 flex justify-center gap-1">
             <span className="w-2 h-2 rounded-full bg-amber-200"></span>
             <span className="w-2 h-2 rounded-full bg-amber-300"></span>
             <span className="w-2 h-2 rounded-full bg-amber-400"></span>
          </div>
        </div>
      )}
    </div>
  );
};

export default NearbySuggestions;
