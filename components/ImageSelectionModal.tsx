
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trip } from '../types';
import { searchRealImages } from '../geminiService';

interface ImageSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (url: string) => void;
  tripName: string;
  destination: string;
  currentUrl: string;
  trip?: Trip;
  onGenerate: (prompt: string) => Promise<string>;
}

const ImageThumbnail = ({ url, index, isSelected, onSelect }: { url: string; index: number; isSelected: boolean; onSelect: () => void; key?: React.Key }) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) return null;

  return (
    <button
      onClick={onSelect}
      className={`relative aspect-video rounded-xl overflow-hidden border-4 transition-all ${isSelected ? 'border-indigo-500 scale-95 shadow-lg' : 'border-transparent hover:border-slate-200'}`}
    >
      <img 
        src={url} 
        className="w-full h-full object-cover" 
        alt={`Result ${index}`} 
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
      />
    </button>
  );
};

const ImageSelectionModal: React.FC<ImageSelectionModalProps> = ({ 
  isOpen, 
  onClose, 
  onSave, 
  tripName, 
  destination, 
  currentUrl,
  trip,
  onGenerate
}) => {
  const [mode, setMode] = useState<'url' | 'ai' | 'search'>('search');
  const [urlInput, setUrlInput] = useState(currentUrl);
  const [searchQuery, setSearchQuery] = useState(`${destination} travel`);
  const [searchResults, setSearchResults] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  
  // Generate a context-aware prompt based on the trip itinerary
  const getContextPrompt = () => {
    let context = '';
    if (trip && trip.itinerary && trip.itinerary.length > 0) {
      const highlights = trip.itinerary
        .flatMap(day => day.items)
        .slice(0, 5) // Take first 5 items as highlights
        .map(item => item.title)
        .join(', ');
      
      if (highlights) {
        context = ` Highlights include: ${highlights}.`;
      }
    }
    return `Scenic travel photography of ${destination}, capturing the vibe of "${tripName}".${context} Cinematic lighting, 4k resolution.`;
  };

  const [prompt, setPrompt] = useState(getContextPrompt());
  const [style, setStyle] = useState<'cinematic' | 'vintage' | 'minimalist' | 'watercolor' | 'cyberpunk'>('cinematic');
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const styles = {
    cinematic: 'Cinematic travel photography, high-end, 4k, professional lighting.',
    vintage: 'Vintage film photography, grainy, warm tones, 70s travel aesthetic.',
    minimalist: 'Minimalist composition, clean lines, soft natural light, architectural focus.',
    watercolor: 'Dreamy watercolor painting, artistic, soft edges, vibrant washes.',
    cyberpunk: 'Cyberpunk aesthetic, neon lights, high contrast, futuristic city vibes.'
  };

  useEffect(() => {
    if (isOpen) {
      setPrompt(getContextPrompt());
      setGeneratedImage(null);
      setUrlInput(currentUrl);
      const initialSearch = `${tripName} ${destination}`;
      setSearchQuery(initialSearch);
      setSearchResults([]);
      handleSearch(initialSearch);
    }
  }, [isOpen, tripName, destination, currentUrl, trip]);

  const handleSearch = async (query: string) => {
    setIsSearching(true);
    try {
      const results = await searchRealImages(query);
      setSearchResults(results);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearching(false);
    }
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      const fullPrompt = `${prompt} Style: ${styles[style]}`;
      const result = await onGenerate(fullPrompt);
      if (result) {
        setGeneratedImage(result);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = () => {
    if (mode === 'ai' && generatedImage) {
      onSave(generatedImage);
    } else if (mode === 'search') {
      onSave(urlInput);
    } else {
      onSave(urlInput);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-[2.5rem] w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <div>
            <h3 className="text-2xl font-black text-slate-800 tracking-tight">Trip Cover Art</h3>
            <p className="text-sm font-medium text-slate-500">Customize how your adventure looks</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-200 text-slate-500 hover:bg-slate-300 flex items-center justify-center font-bold">×</button>
        </div>

        <div className="p-8 overflow-y-auto custom-scrollbar">
          <div className="flex bg-slate-100 p-1 rounded-xl mb-6">
            <button 
              onClick={() => setMode('search')}
              className={`flex-1 py-3 rounded-lg text-sm font-black uppercase tracking-widest transition-all ${mode === 'search' ? 'bg-white shadow-sm text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
            >
              🔍 Search
            </button>
            <button 
              onClick={() => setMode('ai')}
              className={`flex-1 py-3 rounded-lg text-sm font-black uppercase tracking-widest transition-all ${mode === 'ai' ? 'bg-white shadow-sm text-amber-600' : 'text-slate-400 hover:text-slate-600'}`}
            >
              ✨ AI Art
            </button>
            <button 
              onClick={() => setMode('url')}
              className={`flex-1 py-3 rounded-lg text-sm font-black uppercase tracking-widest transition-all ${mode === 'url' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-400 hover:text-slate-600'}`}
            >
              🔗 URL
            </button>
          </div>

          <div className="min-h-[300px] bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden relative mb-6">
            {(mode === 'ai' ? generatedImage : urlInput) ? (
              <img 
                src={mode === 'ai' ? generatedImage! : urlInput} 
                className="w-full h-full object-cover absolute inset-0"
                alt="Preview"
                referrerPolicy="no-referrer"
                onError={() => mode === 'search' && setUrlInput('')}
              />
            ) : (
              <div className="text-slate-300 font-bold text-center p-4">
                <span className="text-4xl block mb-2">🖼️</span>
                Preview will appear here
              </div>
            )}
            
            {(isGenerating || isSearching) && (
              <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center z-10">
                <div className="flex flex-col items-center gap-3">
                  <div className={`w-10 h-10 border-4 ${isGenerating ? 'border-amber-200 border-t-amber-500' : 'border-indigo-200 border-t-indigo-500'} rounded-full animate-spin`}></div>
                  <p className={`text-xs font-black uppercase tracking-widest animate-pulse ${isGenerating ? 'text-amber-600' : 'text-indigo-600'}`}>
                    {isGenerating ? 'Designing...' : 'Searching...'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {mode === 'search' && (
            <div className="space-y-6">
              <div className="flex gap-2">
                <input 
                  type="text"
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-medium text-sm focus:ring-2 focus:ring-indigo-400 outline-none"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch(searchQuery)}
                  placeholder="Search for real photos..."
                />
                <button 
                  onClick={() => handleSearch(searchQuery)}
                  className="px-6 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-all"
                >
                  Search
                </button>
              </div>
              
              <div className="grid grid-cols-3 gap-3">
                {isSearching ? (
                  <div className="col-span-3 py-12 flex flex-col items-center justify-center space-y-4">
                    <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
                    <p className="text-xs font-black uppercase tracking-widest text-indigo-600 animate-pulse">Scanning the web...</p>
                  </div>
                ) : (
                  searchResults.map((url, i) => (
                    <ImageThumbnail 
                      key={i} 
                      url={url} 
                      index={i} 
                      isSelected={urlInput === url} 
                      onSelect={() => setUrlInput(url)} 
                    />
                  ))
                )}
                {!isSearching && searchResults.length === 0 && (
                  <div className="col-span-3 py-12 text-center text-slate-400 font-medium italic">
                    No real photos found. Try a different search or use AI.
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === 'ai' ? (
            <div className="space-y-6">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Choose Style</label>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(styles) as Array<keyof typeof styles>).map((s) => (
                    <button
                      key={s}
                      onClick={() => setStyle(s)}
                      className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border-2 ${style === s ? 'bg-amber-500 border-amber-500 text-white shadow-lg shadow-amber-100' : 'bg-white border-slate-100 text-slate-400 hover:border-slate-200'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">AI Art Prompt</label>
                <textarea 
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-medium text-sm focus:ring-2 focus:ring-amber-400 outline-none resize-none"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </div>
              <button 
                onClick={handleGenerate}
                disabled={isGenerating || !prompt}
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-lg shadow-amber-100 hover:scale-[1.01] active:scale-[0.98] transition-all disabled:opacity-50"
              >
                {isGenerating ? 'Dreaming up visual...' : 'Generate with Gemini 3.1'}
              </button>
            </div>
          ) : (
             <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Direct Image Link</label>
              <input 
                type="text"
                placeholder="https://images.unsplash.com/..."
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-medium text-sm focus:ring-2 focus:ring-slate-400 outline-none"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
              />
              <p className="text-[10px] text-slate-400 mt-2 font-medium">Paste a direct link to a JPG or PNG file for best results.</p>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex gap-4">
          <button 
            onClick={onClose}
            className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
          >
            Cancel
          </button>
          <button 
            onClick={handleSave}
            disabled={mode === 'ai' && !generatedImage}
            className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-black text-sm uppercase tracking-widest shadow-lg hover:bg-black transition-all active:scale-[0.98] disabled:opacity-50"
          >
            Apply Cover
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default ImageSelectionModal;
