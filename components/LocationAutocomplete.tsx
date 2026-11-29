
import React, { useState, useEffect, useRef } from 'react';
import { getLocationSuggestions } from '../geminiService';

interface LocationAutocompleteProps {
  value: string;
  onChange: (value: string, coordinates?: { lat: number; lng: number }) => void;
  placeholder?: string;
  className?: string;
  context?: string;
}

const LocationAutocomplete: React.FC<LocationAutocompleteProps> = ({ 
  value, 
  onChange, 
  placeholder, 
  className,
  context 
}) => {
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      // Only search if the value is long enough and we haven't just selected a suggestion
      // We use a simple heuristic: if the value matches a suggestion title exactly, we might have just selected it.
      // But better to just check if showSuggestions is true.
      if (value.length >= 2 && showSuggestions) {
        setIsLoading(true);
        const results = await getLocationSuggestions(value, context);
        setSuggestions(results);
        setIsLoading(false);
      } else {
        setSuggestions([]);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [value, context, showSuggestions]);

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setShowSuggestions(true);
        }}
        onFocus={() => setShowSuggestions(true)}
        placeholder={placeholder}
        className={className}
      />
      
      {showSuggestions && (suggestions.length > 0 || isLoading) && (
        <div className="absolute z-[1000] w-full mt-2 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          {isLoading ? (
            <div className="p-4 flex items-center justify-center gap-3">
              <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-600 rounded-full animate-spin"></div>
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Searching...</span>
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onChange(s.title, { lat: s.lat, lng: s.lng });
                    setShowSuggestions(false);
                  }}
                  className="w-full px-5 py-4 text-left hover:bg-slate-50 transition-colors flex items-start gap-3 border-b border-slate-50 last:border-0"
                >
                  <span className="text-lg mt-0.5">📍</span>
                  <div>
                    <div className="font-bold text-slate-800 text-sm">{s.title}</div>
                    <div className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">{s.location}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default LocationAutocomplete;
