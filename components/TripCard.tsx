import React, { useState } from 'react';
import { Trip } from '../types';
import { useLanguage } from './LanguageContext';

interface TripCardProps {
  trip: Trip;
  onClick: () => void;
  onChangeImage: () => void;
}

const TripCard: React.FC<TripCardProps> = ({ trip, onClick, onChangeImage }) => {
  const { language, isRTL } = useLanguage();
  // Safe seed for random fallbacks if needed
  const seed = encodeURIComponent(trip.destination || 'travel');
  
  // High quality placeholder as primary fallback if no custom image is set
  const fallbackCover = `https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=800&q=80`;
  const [hasError, setHasError] = useState(false);

  const displayUrl = hasError 
    ? fallbackCover 
    : (trip.coverImageUrl || `https://picsum.photos/seed/${seed}/800/400`);

  const handleImageError = () => {
    if (!hasError) setHasError(true);
  };

  // Reset error state if trip imageUrl changes
  React.useEffect(() => {
    setHasError(false);
  }, [trip.coverImageUrl]);

  // Extract creator email (assuming it's the first one) and other collaborators
  const creatorEmail = trip.collaborators?.[0] || 'Creator';
  const otherCollaborators = trip.collaborators?.slice(1) || [];

  return (
    <div 
      onClick={onClick}
      className={`group bg-white rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-2xl hover:scale-[1.02] transition-all duration-500 cursor-pointer overflow-hidden flex flex-col h-full ${isRTL ? 'text-right' : 'text-left'}`}
    >
      <div className="relative h-56 w-full overflow-hidden bg-slate-100">
        <img 
          src={displayUrl} 
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" 
          alt={trip.destination}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={handleImageError}
        />
        
        {/* Visual Overlay Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />

        {/* Change Image Trigger */}
        <button 
          onClick={(e) => { e.stopPropagation(); onChangeImage(); }}
          className={`absolute bottom-4 ${isRTL ? 'left-4' : 'right-4'} w-10 h-10 bg-white/40 backdrop-blur-xl rounded-2xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:bg-white hover:text-amber-500 text-white shadow-xl scale-90 group-hover:scale-100`}
          title={isRTL ? 'שנה תמונת נושא' : 'Change Cover Image'}
        >
          <span className="text-xl">📷</span>
        </button>

        <div className={`absolute top-6 ${isRTL ? 'right-6' : 'left-6'} bg-white/90 backdrop-blur px-3 py-1 rounded-xl text-[10px] font-black text-amber-600 uppercase tracking-widest shadow-xl border border-white/50`}>
          {isRTL ? (
            trip.budget === 'economy' ? 'חיסכון' :
            trip.budget === 'standard' ? 'סטנדרט' : 'יוקרה'
          ) : trip.budget}
        </div>
      </div>
      
      <div className="p-8 flex flex-col flex-1">
        <h3 className="text-2xl font-black text-slate-800 mb-2 line-clamp-1 tracking-tight">{trip.name}</h3>
        <p className={`text-slate-500 text-sm mb-6 flex items-center gap-2 font-medium ${isRTL ? 'flex-row-reverse' : ''}`}>
          <span className="text-amber-500 text-lg">📍</span> {trip.destination}
        </p>
        
        <div className={`mt-auto flex items-center justify-between pt-6 border-t border-slate-50 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div className={`flex ${isRTL ? 'space-x-reverse -space-x-3' : '-space-x-3'}`}>
            {/* Creator Avatar */}
            <div className="relative" title={creatorEmail}>
              {trip.creatorAvatar ? (
                <img 
                   src={trip.creatorAvatar} 
                   className="w-10 h-10 rounded-full border-4 border-white shadow-lg bg-slate-200 object-cover" 
                   alt={creatorEmail}
                   loading="lazy"
                   referrerPolicy="no-referrer"
                   onError={(e) => {
                     (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(creatorEmail)}&background=fef3c7&color=d97706`;
                   }}
                />
              ) : (
                <div className="w-10 h-10 rounded-full border-4 border-white shadow-lg bg-amber-100 text-amber-600 flex items-center justify-center font-black text-sm uppercase">
                  {creatorEmail.charAt(0)}
                </div>
              )}
              <div className={`absolute -bottom-1 ${isRTL ? '-left-1' : '-right-1'} w-4 h-4 bg-amber-500 border-2 border-white rounded-full flex items-center justify-center text-[6px] text-white font-black`}>★</div>
            </div>

            {/* Other Collaborators */}
            {otherCollaborators.map((email, i) => (
              <div key={i} className="relative" title={email}>
                <div className="w-10 h-10 rounded-full border-4 border-white shadow-lg bg-slate-100 text-slate-600 flex items-center justify-center font-black text-sm uppercase">
                  {email.charAt(0)}
                </div>
              </div>
            ))}
          </div>
          <div className="bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100 shadow-sm">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              {new Date(trip.startDate).toLocaleDateString(language === 'he' ? 'he-IL' : 'en-US', { month: 'short', day: 'numeric' })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TripCard;
