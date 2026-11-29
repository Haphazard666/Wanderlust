
import React, { useState, useRef } from 'react';
import { User } from '../types';
import { motion } from 'framer-motion';
import { useLanguage } from './LanguageContext';
import { useTranslation } from '../i18n';

interface ProfileViewProps {
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  onLogout?: () => void;
}

const ProfileView: React.FC<ProfileViewProps> = ({ user, onUpdateUser, onLogout }) => {
  const { language, isRTL } = useLanguage();
  const { t } = useTranslation(language);
  const [formData, setFormData] = useState<User>(user);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ageGroups = ['18-24 (Gen Z)', '25-34 (Millennial)', '35-44', '45-54', '55+'];
  const travelStyles = isRTL 
    ? ['סייר סולו', 'מטייל יוקרה', 'תרמילאי', 'מכוון משפחה', 'נווד דיגיטלי', 'נווד קולינרי', 'נופש רגוע']
    : ['Solo Explorer', 'Luxury Traveler', 'Backpacker', 'Family Oriented', 'Digital Nomad', 'Foodie Nomad', 'Relaxed Vacationer'];
    
  const allInterests = isRTL ? [
    'אוכל', 'שווקי רחוב', 'שווקי פשפשים', 'שווקי אוכל', 
    'מוזיאונים', 'טבע', 'אוכל', 'חיי לילה', 'קניות', 'היסטוריה', 
    'חוף ים', 'טרקים', 'ארכיטקטורה', 'צילום', 'אמנות', 'ספורט אתגרי'
  ] : [
    'Foodies', 'Street Markets', 'Flea Markets', 'Food Markets', 
    'Museums', 'Nature', 'Food', 'Nightlife', 'Shopping', 'History', 
    'Beach', 'Hiking', 'Architecture', 'Photography', 'Art', 'Extreme Sports'
  ];

  const handleSave = () => {
    setIsSaving(true);
    setTimeout(() => {
      onUpdateUser(formData);
      setIsSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    }, 800);
  };

  const toggleInterest = (interest: string) => {
    setFormData(prev => ({
      ...prev,
      interests: prev.interests.includes(interest)
        ? prev.interests.filter(i => i !== interest)
        : [...prev.interests, interest]
    }));
  };

  const randomizeAvatar = (e: React.MouseEvent) => {
    e.stopPropagation();
    const seeds = ['traveler', 'nomad', 'explorer', 'hiker', 'pilot', 'sailing'];
    const randomSeed = seeds[Math.floor(Math.random() * seeds.length)];
    const newAvatar = `https://picsum.photos/seed/${randomSeed + Math.random()}/200`;
    setFormData({ ...formData, avatar: newAvatar });
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setFormData({ ...formData, avatar: result });
    };
    reader.readAsDataURL(file);
  };

  const triggerUpload = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className={`p-6 lg:p-12 max-w-5xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500 ${isRTL ? 'text-right' : 'text-left'}`}>
      <div className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-12 ${isRTL ? 'md:flex-row-reverse' : ''}`}>
        <div>
          <h2 className="text-4xl font-black text-slate-800 tracking-tight">{t('profile_title')}</h2>
          <p className="text-slate-500 font-medium mt-1">{t('profile_tagline')}</p>
        </div>
        <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
          {onLogout && (
            <button
              onClick={onLogout}
              className="px-6 py-4 rounded-2xl font-black transition-all flex items-center gap-3 shadow-xl active:scale-95 bg-red-50 text-red-600 shadow-red-100 hover:bg-red-100"
            >
              {t('logout')}
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className={`px-8 py-4 rounded-2xl font-black transition-all flex items-center gap-3 shadow-xl active:scale-95 ${
              saveSuccess 
              ? 'bg-emerald-500 text-white shadow-emerald-100' 
              : 'bg-slate-900 text-white shadow-slate-100 hover:bg-black'
            }`}
          >
            {isSaving ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : saveSuccess ? `✓ ${t('saved')}` : t('save_identity')}
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-10 ${isRTL ? 'lg:flex-row-reverse' : ''}`}>
        <div className="lg:col-span-4 space-y-8">
          <div className="bg-white rounded-[3rem] p-10 shadow-xl shadow-slate-100/50 border border-slate-50 flex flex-col items-center text-center">
            <div className="relative group mb-6">
              <div className="w-40 h-40 rounded-[2.5rem] overflow-hidden border-4 border-white shadow-2xl relative">
                <img src={formData.avatar || "https://picsum.photos/seed/user/200"} className="w-full h-full object-cover" alt="Profile" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                  <button onClick={triggerUpload} className="text-white text-[10px] font-black uppercase tracking-widest bg-white/20 px-3 py-1.5 rounded-lg transition-colors">{t('upload_photo')}</button>
                  <button onClick={randomizeAvatar} className="text-white text-[10px] font-black uppercase tracking-widest bg-white/10 px-3 py-1.5 rounded-lg transition-colors">{t('randomize')}</button>
                </div>
              </div>
              <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleAvatarUpload} />
            </div>
            <h3 className="text-2xl font-black text-slate-800">{formData.firstName} {formData.lastName}</h3>
            
            <div className="mt-8 w-full">
              <label className={`block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3 ${isRTL ? 'text-right' : 'text-left'}`}>{t('about_me')}</label>
              <textarea 
                className={`w-full bg-slate-50 border border-slate-100 rounded-2xl p-4 text-sm font-medium focus:ring-2 focus:ring-amber-400 focus:outline-none h-32 resize-none transition-all ${isRTL ? 'text-right' : ''}`}
                placeholder={t('bio_placeholder')}
                value={formData.bio || ''}
                onChange={e => setFormData({...formData, bio: e.target.value})}
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-8">
          <div className="bg-white rounded-[3rem] p-10 shadow-xl shadow-slate-100/50 border border-slate-50">
            <h3 className={`text-xl font-black text-slate-800 mb-8 flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <span className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center text-sm">👤</span>
              {t('personal_details')}
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('first_name')}</label>
                <input type="text" className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right' : ''}`} value={formData.firstName} onChange={e => setFormData({...formData, firstName: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('age_group')}</label>
                <select className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right' : ''}`} value={formData.ageGroup} onChange={e => setFormData({...formData, ageGroup: e.target.value})}>
                  <option value="">{t('select_age')}</option>
                  {ageGroups.map(group => <option key={group} value={group}>{group}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('travel_style')}</label>
                <select className={`w-full px-5 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-amber-400 transition-all font-medium text-sm ${isRTL ? 'text-right' : ''}`} value={formData.travelStyle} onChange={e => setFormData({...formData, travelStyle: e.target.value})}>
                  <option value="">{t('select_style')}</option>
                  {travelStyles.map(style => <option key={style} value={style}>{style}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-[3rem] p-10 shadow-xl shadow-slate-100/50 border border-slate-50">
            <h3 className={`text-xl font-black text-slate-800 mb-8 flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <span className="w-8 h-8 bg-teal-100 rounded-lg flex items-center justify-center text-sm">🎒</span>
              {t('activity_interests')}
            </h3>
            
            <div className={`flex flex-wrap gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
              {allInterests.map(interest => {
                const isSelected = formData.interests.includes(interest);
                return (
                  <button
                    key={interest}
                    onClick={() => toggleInterest(interest)}
                    className={`px-6 py-3 rounded-2xl text-xs font-black transition-all border ${
                      isSelected 
                      ? 'bg-amber-500 border-amber-500 text-white shadow-lg shadow-amber-100 scale-105' 
                      : 'bg-slate-50 border-slate-100 text-slate-400 hover:border-amber-200 hover:text-slate-600'
                    }`}
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileView;
