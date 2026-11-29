
import React, { useState, useEffect } from 'react';
import { BudgetLevel, TravelPace, TransportationPreference } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import LocationAutocomplete from './LocationAutocomplete';
import { Logo } from './Logo';
import { useLanguage } from './LanguageContext';
import { useTranslation } from '../i18n';

interface CreateTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  isGenerating: boolean;
}

const CreateTripModal: React.FC<CreateTripModalProps> = ({ isOpen, onClose, onSubmit, isGenerating }) => {
  const { language, isRTL } = useLanguage();
  const { t } = useTranslation(language);

  const loadingSteps = isRTL ? [
    "מפעיל את מנוע ה-AI של Gemini...",
    "בודק לוחות אירועים תרבותיים מקומיים...",
    "מחפש פנינים נסתרות בדירוג גבוה...",
    "מחשב מסלולים לוגיסטיים אופטימליים...",
    "מתאים את התוכנית לקצב ולתקציב שלך...",
    "מבצע חיפוש נתונים בזמן אמת...",
    "מגבש את מסלול הטיול המותאם אישית שלך..."
  ] : [
    "Awakening Gemini reasoning engine...",
    "Consulting local cultural calendars...",
    "Scouting top-rated hidden gems...",
    "Calculating optimal logistical paths...",
    "Calibrating to your pace and budget...",
    "Grounding data with real-time search...",
    "Finalizing your bespoke itinerary..."
  ];

  const [formData, setFormData] = useState({
    tripName: '',
    destination: '',
    coordinates: null as { lat: number; lng: number } | null,
    startDate: '',
    endDate: '',
    isFlexible: false,
    flexibleMonth: language === 'he' ? 'כל חודש' : 'Any Month',
    durationDays: 7,
    budget: 'standard' as BudgetLevel,
    pace: 'moderate' as TravelPace,
    interests: [] as string[],
    customInstructions: '',
    coverImageUrl: '',
    travelers: 2,
    travelerType: 'couple',
    transportationPreferences: [] as TransportationPreference[]
  });

  const [loadingStepIdx, setLoadingStepIdx] = useState(0);

  useEffect(() => {
    let interval: any;
    if (isGenerating) {
      interval = setInterval(() => {
        setLoadingStepIdx((prev) => (prev + 1) % loadingSteps.length);
      }, 3000);
    } else {
      setLoadingStepIdx(0);
    }
    return () => clearInterval(interval);
  }, [isGenerating, loadingSteps.length]);

  if (!isOpen) return null;

  const interestsList = isRTL ? [
    'אוכל', 'שווקי רחוב', 'שווקי פשפשים', 'שווקי אוכל', 
    'מוזיאונים', 'טבע', 'חיי לילה', 'קניות', 
    'היסטוריה', 'חוף ים', 'טרקים', 'ארכיטקטורה', 'צילום'
  ] : [
    'Foodies', 'Street Markets', 'Flea Markets', 'Food Markets', 
    'Museums', 'Nature', 'Food', 'Nightlife', 'Shopping', 
    'History', 'Beach', 'Hiking', 'Architecture', 'Photography'
  ];
  
  const months = language === 'he' ? [
    'כל חודש', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ] : [
    'Any Month', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'
  ];
  
  const suggestionChips = isRTL ? [
    "פעילויות ידידותיות לילדים",
    "מסעדות טבעוניות בלבד",
    "להימנע ממלכודות תיירים",
    "נקודות צילום נסתרות",
    "ללא הליכות ארוכות",
    "אווירה רומנטית"
  ] : [
    "Kid-friendly activities",
    "Strictly Vegan dining",
    "Avoid tourist traps",
    "Hidden photography spots",
    "No long walks/hiking",
    "Romantic atmosphere"
  ];

  const toggleInterest = (interest: string) => {
    setFormData(prev => ({
      ...prev,
      interests: prev.interests.includes(interest) 
        ? prev.interests.filter(i => i !== interest)
        : [...prev.interests, interest]
    }));
  };

  const toggleTransportation = (pref: TransportationPreference) => {
    setFormData(prev => ({
      ...prev,
      transportationPreferences: prev.transportationPreferences.includes(pref)
        ? prev.transportationPreferences.filter(p => p !== pref)
        : [...prev.transportationPreferences, pref]
    }));
  };

  const addSuggestion = (text: string) => {
    const current = formData.customInstructions.trim();
    const separator = current ? ", " : "";
    if (!current.includes(text)) {
      setFormData({ ...formData, customInstructions: current + separator + text });
    }
  };

  const handleSubmit = () => {
    onSubmit({
      ...formData,
      language, // Pass current language for AI generation
      dates: {
        isFlexible: formData.isFlexible,
        start: formData.startDate,
        end: formData.endDate,
        month: formData.flexibleMonth,
        duration: formData.durationDays
      }
    });
  };

  const handleDurationChange = (val: string) => {
    const numericValue = val.replace(/\D/g, '');
    const num = parseInt(numericValue);
    setFormData({ ...formData, durationDays: isNaN(num) ? 0 : num });
  };

  return (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm ${isRTL ? 'font-heebo' : 'font-sans'}`}>
      <div className={`bg-white rounded-[2.5rem] w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-300 relative ${isRTL ? 'text-right' : 'text-left'}`}>
        <AnimatePresence>
          {isGenerating && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-white/95 backdrop-blur-md flex flex-col items-center justify-center p-12 text-center"
            >
              <div className="relative mb-12">
                <Logo size={96} className="animate-spin duration-[10s] shadow-2xl rounded-3xl" />
                <div className="absolute inset-0 flex items-center justify-center text-2xl">✨</div>
              </div>
              
              <h3 className="text-3xl font-black text-slate-800 mb-4 tracking-tighter">
                {isRTL ? 'יוצר את המסע שלך' : 'Crafting Your Legend'}
              </h3>
              
              <div className="h-8 overflow-hidden w-full max-w-sm">
                <AnimatePresence mode="wait">
                  <motion.p 
                    key={loadingStepIdx}
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -20, opacity: 0 }}
                    className="text-amber-600 font-black uppercase tracking-widest text-[10px]"
                  >
                    {loadingSteps[loadingStepIdx]}
                  </motion.p>
                </AnimatePresence>
              </div>

              <div className="mt-12 w-full max-w-xs bg-slate-100 h-1.5 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: 25, ease: "linear" }}
                  className="h-full bg-amber-500"
                />
              </div>
              <p className="mt-4 text-[9px] text-slate-400 font-bold uppercase tracking-widest">
                {isRTL ? 'מגבש תבונה מלאכותית בזמן אמת באמצעות Gemini 3' : 'Grounding live intelligence via Gemini 3'}
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative h-32 bg-amber-500 overflow-hidden">
          <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10" />
          <div className={`absolute bottom-6 ${isRTL ? 'right-8 text-right' : 'left-8 text-left'}`}>
            <h2 className="text-3xl font-black text-white leading-none">
              {isRTL ? 'התחל את המסע שלך' : 'Start Your Quest'}
            </h2>
            <p className="text-amber-100 font-medium mt-1">
              {isRTL ? 'לאן וונדררלוסט AI ייקח אותך?' : 'Where will Wandererlust AI take you?'}
            </p>
          </div>
          {!isGenerating && (
            <button onClick={onClose} className={`absolute top-6 ${isRTL ? 'left-8' : 'right-8'} text-white/80 hover:text-white text-2xl`}>×</button>
          )}
        </div>

        <div className="p-8 space-y-6 max-h-[80vh] overflow-y-auto hide-scrollbar">
          <div className="space-y-6">
            <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={isRTL ? 'md:order-2' : ''}>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                  {isRTL ? 'שם הטיול' : 'Trip Name'}
                </label>
                <input 
                  type="text" 
                  placeholder={isRTL ? 'למשל: סיור קולינרי באיטליה...' : 'e.g. Italian Foodie Tour...'}
                  className={`w-full px-5 py-3 rounded-2xl bg-slate-50 border border-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white transition-all font-medium ${isRTL ? 'text-right' : ''}`}
                  value={formData.tripName}
                  onChange={e => setFormData({...formData, tripName: e.target.value})}
                />
              </div>
              <div className={isRTL ? 'md:order-1' : ''}>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                  {t('destination_label')}
                </label>
                <LocationAutocomplete 
                  placeholder={t('destination_placeholder')}
                  className={`w-full px-5 py-3 rounded-2xl bg-slate-50 border border-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white transition-all font-medium ${isRTL ? 'text-right' : ''}`}
                  value={formData.destination}
                  onChange={(val, coords) => setFormData({...formData, destination: val, coordinates: coords || null})}
                />
              </div>
            </div>

            <div className="bg-slate-50 p-6 rounded-[2rem] space-y-4 border border-slate-100">
              <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className={isRTL ? 'text-right' : ''}>
                  <h4 className="font-black text-slate-800">
                    {isRTL ? 'העדפות תאריכים' : 'Date Preferences'}
                  </h4>
                  <p className="text-xs text-slate-500 font-medium">
                    {isRTL ? 'מתי חשבת לנסוע?' : 'When are you thinking of going?'}
                  </p>
                </div>
                <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className={`text-[10px] font-black uppercase tracking-widest transition-colors ${!formData.isFlexible ? 'text-amber-600' : 'text-slate-300'}`}>
                    {isRTL ? 'ספציפי' : 'Specific'}
                  </span>
                  <button 
                    onClick={() => setFormData({...formData, isFlexible: !formData.isFlexible})}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${formData.isFlexible ? 'bg-amber-500' : 'bg-slate-200'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.isFlexible ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                  <span className={`text-[10px] font-black uppercase tracking-widest transition-colors ${formData.isFlexible ? 'text-amber-600' : 'text-slate-300'}`}>
                    {isRTL ? 'גמיש' : 'Flexible'}
                  </span>
                </div>
              </div>

              {formData.isFlexible ? (
                <div className={`grid grid-cols-2 gap-4 animate-in fade-in slide-in-from-top-2 duration-300 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className={isRTL ? 'order-2' : ''}>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                      {isRTL ? 'חודש יעד' : 'Target Month'}
                    </label>
                    <select 
                      className={`w-full px-4 py-2 rounded-xl bg-white border border-slate-100 text-sm focus:outline-none font-bold ${isRTL ? 'text-right' : ''}`}
                      value={formData.flexibleMonth}
                      onChange={e => setFormData({...formData, flexibleMonth: e.target.value})}
                    >
                      {months.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className={isRTL ? 'order-1' : ''}>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                      {isRTL ? 'משך ימים' : 'Duration (Days)'}
                    </label>
                    <input 
                      type="text" 
                      placeholder={isRTL ? 'למשל: 7' : 'e.g. 7'}
                      className={`w-full px-4 py-2 rounded-xl bg-white border border-slate-100 text-sm focus:outline-none font-bold ${isRTL ? 'text-right' : ''}`}
                      value={formData.durationDays || ''}
                      onChange={e => handleDurationChange(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className={`grid grid-cols-2 gap-4 animate-in fade-in slide-in-from-top-2 duration-300 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className={isRTL ? 'order-2' : ''}>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">{t('start_date')}</label>
                    <input 
                      type="date" 
                      className={`w-full px-4 py-2 rounded-xl bg-white border border-slate-100 text-sm font-bold ${isRTL ? 'text-right' : ''}`}
                      value={formData.startDate}
                      onChange={e => setFormData({...formData, startDate: e.target.value})}
                    />
                  </div>
                  <div className={isRTL ? 'order-1' : ''}>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">{t('end_date')}</label>
                    <input 
                      type="date" 
                      className={`w-full px-4 py-2 rounded-xl bg-white border border-slate-100 text-sm font-bold ${isRTL ? 'text-right' : ''}`}
                      value={formData.endDate}
                      onChange={e => setFormData({...formData, endDate: e.target.value})}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={isRTL ? 'md:order-2' : ''}>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">{t('travelers')}</label>
                <div className={`flex items-center bg-slate-50 rounded-2xl border border-slate-100 overflow-hidden ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <button 
                    onClick={() => setFormData({...formData, travelers: Math.max(1, formData.travelers - 1)})}
                    className="px-4 py-3 text-slate-500 hover:bg-slate-200 hover:text-slate-800 font-black transition-all"
                  >-</button>
                  <div className="flex-1 text-center font-bold text-slate-800">{formData.travelers}</div>
                  <button 
                    onClick={() => setFormData({...formData, travelers: Math.min(20, formData.travelers + 1)})}
                    className="px-4 py-3 text-slate-500 hover:bg-slate-200 hover:text-slate-800 font-black transition-all"
                  >+</button>
                </div>
              </div>
              <div className={isRTL ? 'md:order-1' : ''}>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                  {isRTL ? 'סוג קבוצה' : 'Group Type'}
                </label>
                <select 
                  className={`w-full px-5 py-3 rounded-2xl bg-slate-50 border border-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white transition-all font-bold text-slate-600 appearance-none ${isRTL ? 'text-right' : ''}`}
                  value={formData.travelerType}
                  onChange={e => setFormData({...formData, travelerType: e.target.value})}
                >
                  <option value="solo">{isRTL ? 'יחיד' : 'Solo'}</option>
                  <option value="couple">{isRTL ? 'זוג' : 'Couple'}</option>
                  <option value="family">{isRTL ? 'משפחה' : 'Family'}</option>
                  <option value="friends">{isRTL ? 'חברים' : 'Friends'}</option>
                  <option value="business">{isRTL ? 'עסקים' : 'Business'}</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
              {isRTL ? 'ערכת נושא מותאמת' : 'Custom Theme'}
            </label>
            <input 
              type="text" 
              placeholder={isRTL ? 'הדבק קישור לתמונה מ-Unsplash (אופציונלי)' : 'Paste an Unsplash image URL (optional)'}
              className={`w-full px-5 py-3 rounded-2xl bg-slate-50 border border-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right' : ''}`}
              value={formData.coverImageUrl}
              onChange={e => setFormData({...formData, coverImageUrl: e.target.value})}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">{t('pace')}</label>
            <div className="grid grid-cols-3 gap-2">
              {(['relaxed', 'moderate', 'packed', 'immersive', 'spontaneous'] as TravelPace[]).map(p => {
                const icon = p === 'relaxed' ? '🧘' : p === 'moderate' ? '🚶' : p === 'packed' ? '⚡' : p === 'immersive' ? '🌍' : '🎲';
                const label = isRTL ? (
                  p === 'relaxed' ? 'רגוע' : p === 'moderate' ? 'מתון' : p === 'packed' ? 'עמוס' : p === 'immersive' ? 'מעמיק' : 'ספונטני'
                ) : p;
                return (
                  <button
                    key={p}
                    onClick={() => setFormData({...formData, pace: p})}
                    className={`py-3 rounded-2xl font-bold capitalize transition-all text-xs ${
                      formData.pace === p ? 'bg-amber-100 text-amber-800 border-2 border-amber-400' : 'bg-slate-50 text-slate-500 border border-slate-100'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <span>{icon}</span>
                      <span>{label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">{t('budget')}</label>
            <div className={`flex gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
              {(['economy', 'standard', 'luxury'] as BudgetLevel[]).map(b => {
                const label = isRTL ? (
                  b === 'economy' ? 'חיסכון' : b === 'standard' ? 'סטנדרט' : 'יוקרה'
                ) : b;
                return (
                  <button
                    key={b}
                    onClick={() => setFormData({...formData, budget: b})}
                    className={`flex-1 py-3 rounded-2xl font-bold capitalize transition-all ${
                      formData.budget === b ? 'bg-slate-800 text-white shadow-lg' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
              {isRTL ? 'העדפות תחבורה' : 'Transportation Preferences'}
            </label>
            <p className="text-[10px] text-slate-400 font-medium mb-3">
              {isRTL ? 'בחר את כל מה שרלוונטי' : 'Select all that apply'}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { id: 'rental_car', label: isRTL ? 'רכב שכור' : 'Rental Car', icon: '🚗' },
                { id: 'public_transit', label: isRTL ? 'תחבורה ציבורית' : 'Public Transit', icon: '🚆' },
                { id: 'taxi_rideshare', label: isRTL ? 'מוניות / שיתוף נסיעות' : 'Taxi / Rideshare', icon: '🚕' },
                { id: 'walking_biking', label: isRTL ? 'הליכה / אופניים' : 'Walking / Biking', icon: '🚲' }
              ].map(pref => (
                <button
                  key={pref.id}
                  onClick={() => toggleTransportation(pref.id as TransportationPreference)}
                  className={`flex items-center gap-4 p-4 rounded-2xl border-2 transition-all ${isRTL ? 'text-right flex-row-reverse' : 'text-left'} ${
                    formData.transportationPreferences.includes(pref.id as TransportationPreference)
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-100 bg-slate-50 text-slate-600 hover:border-slate-200'
                  }`}
                >
                  <span className="text-xl">{pref.icon}</span>
                  <span className="flex-1 font-bold text-sm">{pref.label}</span>
                  {formData.transportationPreferences.includes(pref.id as TransportationPreference) && (
                    <div className="w-5 h-5 bg-amber-500 rounded-full flex items-center justify-center text-white text-[10px]">✓</div>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">{t('interests')}</label>
            <div className={`flex flex-wrap gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
              {interestsList.map(interest => (
                <button
                  key={interest}
                  onClick={() => toggleInterest(interest)}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all border ${
                    formData.interests.includes(interest)
                      ? 'bg-amber-500 border-amber-500 text-white shadow-md'
                      : 'border-slate-200 text-slate-500 hover:border-amber-400 bg-white'
                  }`}
                >
                  {interest}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 p-6 rounded-[2.5rem] border border-slate-100 relative group-focus-within:border-amber-400 transition-colors">
            <div className={`flex items-center justify-between mb-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <span className="text-lg">🪄</span>
                <label className="block text-xs font-black text-slate-800 uppercase tracking-widest">
                  {isRTL ? 'בקשות מיוחדות' : 'Special Requests'}
                </label>
              </div>
              <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest bg-amber-50 px-2 py-1 rounded-md">
                {isRTL ? 'עדיפות גבוהה' : 'High Priority'}
              </span>
            </div>
            
            <div className={`flex flex-wrap gap-2 mb-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
               {suggestionChips.map(chip => (
                 <button 
                  key={chip}
                  onClick={() => addSuggestion(chip)}
                  className="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-3 py-1 rounded-full hover:border-amber-400 hover:text-amber-600 transition-all"
                 >
                   + {chip}
                 </button>
               ))}
            </div>

            <textarea 
              placeholder={isRTL ? 'למשל: אוכל צמחוני בלבד, להימנע מהליכות ארוכות, העדפה לפנינים נסתרות...' : 'e.g. Only vegetarian food, avoid long walks, prefer local hidden gems...'}
              className={`w-full h-32 bg-white border border-slate-100 rounded-2xl p-4 text-sm font-medium focus:ring-2 focus:ring-amber-400 focus:outline-none resize-none transition-all placeholder:text-slate-300 ${isRTL ? 'text-right' : ''}`}
              value={formData.customInstructions}
              onChange={e => setFormData({...formData, customInstructions: e.target.value})}
            />
          </div>

          <div className={`pt-4 flex gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <button 
              onClick={onClose}
              className="px-8 py-4 rounded-2xl font-bold text-slate-500 hover:bg-slate-50 transition-all"
            >
              {isRTL ? 'ביטול' : 'Cancel'}
            </button>
            <button 
              onClick={handleSubmit}
              disabled={isGenerating || !formData.destination}
              className="flex-1 bg-amber-500 text-white py-4 rounded-2xl font-black text-lg shadow-xl shadow-amber-100 hover:bg-amber-600 active:scale-[0.98] transition-all disabled:opacity-50"
            >
              {isGenerating ? (isRTL ? 'ה-AI מתכנן עבורך...' : 'AI is Crafting...') : (isRTL ? 'צור הרפתקה' : 'Generate Adventure')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CreateTripModal;
