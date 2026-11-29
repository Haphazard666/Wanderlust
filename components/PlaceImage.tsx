import React, { useState, useEffect } from 'react';
import { generatePlaceImage, findRealImageURL } from '../geminiService';

// Simple in-memory cache to prevent redundant API calls
const imageCache = new Map<string, string>();

interface PlaceImageProps {
  title: string;
  location: string;
  className?: string;
  fallbackSrc?: string;
  src?: string;
}

export const PlaceImage: React.FC<PlaceImageProps> = ({ title, location, className, fallbackSrc, src }) => {
  const cacheKey = src || `${title}-${location}`;
  const [imgSrc, setImgSrc] = useState<string | null>(src || imageCache.get(cacheKey) || null);
  const [isRealImage, setIsRealImage] = useState(!!src || imageCache.has(cacheKey));
  const [errorType, setErrorType] = useState<'403' | 'other' | null>(null);

  useEffect(() => {
    if (src) {
      setImgSrc(src);
      setIsRealImage(true);
      return;
    }

    if (imageCache.has(cacheKey)) {
      setImgSrc(imageCache.get(cacheKey)!);
      setIsRealImage(true);
      return;
    }

    let isMounted = true;

    // Set initial fallback immediately for perceived speed
    const initialFallback = fallbackSrc || `https://picsum.photos/seed/${encodeURIComponent(title + ' ' + location)}/800/400`;
    setImgSrc(initialFallback);
    setIsRealImage(false);

    const fetchImage = async () => {
      if (!isMounted) return;
      
      // 1. Try Gemini Search
      try {
        const url = await findRealImageURL(`${title} ${location}`);
        if (url && url !== "null" && isMounted) {
          imageCache.set(cacheKey, url);
          setImgSrc(url);
          setIsRealImage(true);
          return;
        }
      } catch (e) {
        console.error("Gemini search failed", e);
      }

      // 2. Fallback to Gemini Image Generation
      try {
        if (!isMounted) return;
        const generatedImage = await generatePlaceImage(title, location);
        if (generatedImage && isMounted) {
          imageCache.set(cacheKey, generatedImage);
          setImgSrc(generatedImage);
          setIsRealImage(true);
          return;
        }
      } catch (e: any) {
        if (e?.message?.includes('403')) setErrorType('403');
        console.error("Gemini image generation failed", e);
      }
    };

    fetchImage();

    return () => {
      isMounted = false;
    };
  }, [title, location, fallbackSrc, cacheKey]);

  const handleImageError = () => {
    // If a "real" image fails to load (404, etc), try generating one instead
    if (isRealImage) {
      console.warn(`Place image failed to load: ${imgSrc}. Attempting generation fallback.`);
      setIsRealImage(false);
      
      const triggerFallback = async () => {
        try {
          const generatedImage = await generatePlaceImage(title, location);
          if (generatedImage) {
            imageCache.set(cacheKey, generatedImage);
            setImgSrc(generatedImage);
            setIsRealImage(true);
          } else {
            setImgSrc(fallbackSrc || `https://picsum.photos/seed/${encodeURIComponent(title + ' ' + location)}/800/400`);
          }
        } catch (e: any) {
          if (e?.message?.includes('403')) setErrorType('403');
          setImgSrc(fallbackSrc || `https://picsum.photos/seed/${encodeURIComponent(title + ' ' + location)}/800/400`);
        }
      };
      
      triggerFallback();
    }
  };

  return (
    <div className={`relative overflow-hidden group ${className}`}>
      <img 
        src={imgSrc || fallbackSrc || `https://picsum.photos/seed/${encodeURIComponent(title + ' ' + location)}/800/400`} 
        alt={title} 
        className={`w-full h-full object-cover transition-all duration-700 ${!isRealImage ? 'opacity-60 grayscale-[0.5]' : 'opacity-100'}`} 
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={handleImageError}
      />
      {!isRealImage && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 bg-black/10 backdrop-blur-[2px]">
          {errorType === '403' ? (
            <div className="bg-black/60 backdrop-blur-md px-4 py-3 rounded-xl border border-white/20 text-center max-w-[80%] shadow-2xl">
              <p className="text-white text-[10px] lowercase font-medium mb-1 opacity-90">key restricted</p>
              <p className="text-white/60 text-[8px] leading-tight">AI image generation requires a personal API key. Connect one in settings.</p>
            </div>
          ) : (
            <div className="bg-white/20 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/30 shadow-lg">
              <span className="text-white text-[8px] font-black uppercase tracking-[0.2em] animate-pulse">Enhancing...</span>
            </div>
          )}
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
    </div>
  );
};
