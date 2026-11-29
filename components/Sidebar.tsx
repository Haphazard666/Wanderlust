
import React, { useState } from 'react';
import { LogoHorizontal, Logo } from './Logo';
import { useLanguage } from './LanguageContext';
import { useTranslation } from '../i18n';

interface SidebarProps {
  activeView: string;
  setActiveView: (view: string) => void;
  user: any;
  onLogout?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ activeView, setActiveView, user, onLogout }) => {
  const { language, setLanguage, isRTL } = useLanguage();
  const { t } = useTranslation(language);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const navItems = [
    { id: 'dashboard', label: t('my_trips'), icon: '⛺' },
    { id: 'settings', label: t('settings'), icon: '🛠️' },
  ];

  return (
    <aside className={`relative hidden lg:flex flex-col bg-white ${isRTL ? 'border-l' : 'border-r'} border-slate-100 h-screen sticky top-0 transition-all duration-300 ${isCollapsed ? 'w-24 px-4 py-8 items-center' : 'w-80 p-8'}`}>
      
      {/* Collapse Toggle Button */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className={`absolute top-10 ${isRTL ? '-left-3' : '-right-3'} w-6 h-6 bg-white border border-slate-200 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-50 z-50 text-[10px] shadow-sm transition-transform duration-300 ${isCollapsed ? 'rotate-180' : ''}`}
      >
        {isRTL ? '▶' : '◀'}
      </button>

      <div className={`mb-8 ${isCollapsed ? 'flex justify-center' : (isRTL ? 'flex justify-end' : '')}`}>
        {isCollapsed ? <Logo size={36} /> : <LogoHorizontal height={48} />}
      </div>

      <nav className="flex-1 space-y-2 w-full">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveView(item.id)}
            className={`w-full flex ${isRTL && !isCollapsed ? 'flex-row-reverse' : ''} ${isCollapsed ? 'justify-center px-0' : 'px-5'} items-center gap-4 py-3.5 rounded-2xl transition-all duration-300 ${!isCollapsed && isRTL ? 'text-right' : 'text-left'} ${
              activeView === item.id
                ? 'bg-amber-50 text-amber-700 font-bold shadow-sm'
                : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
            }`}
            title={isCollapsed ? item.label : undefined}
          >
            <span className="text-xl">{item.icon}</span>
            {!isCollapsed && <span className="text-sm truncate">{item.label}</span>}
          </button>
        ))}
      </nav>

      {/* Language Switcher */}
      <div className={`mb-6 flex gap-2 w-full ${isCollapsed ? 'flex-col' : (isRTL ? 'flex-row-reverse' : 'flex-row')}`}>
        <button 
          onClick={() => setLanguage('en')}
          className={`flex-1 ${isCollapsed ? 'py-3 rounded-xl' : 'py-2 rounded-xl'} text-[10px] font-black uppercase tracking-widest transition-all border-2 flex items-center justify-center ${
            language === 'en' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-400 border-slate-100 hover:border-slate-200'
          }`}
          title="English"
        >
          {isCollapsed ? 'EN' : 'English'}
        </button>
        <button 
          onClick={() => setLanguage('he')}
          className={`flex-1 ${isCollapsed ? 'py-3 rounded-xl' : 'py-2 rounded-xl'} text-[10px] font-black uppercase tracking-widest transition-all border-2 flex items-center justify-center ${
            language === 'he' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-400 border-slate-100 hover:border-slate-200'
          }`}
          title="Hebrew"
        >
          {isCollapsed ? 'עב' : 'עברית'}
        </button>
      </div>

      {/* User Identity Section - Bottom Left/Right */}
      <div className="mt-auto pt-8 border-t border-slate-50 w-full">
        <div className="group relative w-full">
          <div 
            onClick={() => setActiveView('settings')}
            className={`bg-slate-50 rounded-[1.5rem] flex items-center transition-all cursor-pointer border-2 shadow-sm ${
              isCollapsed ? 'justify-center p-2' : `p-4 gap-3 ${isRTL ? 'flex-row-reverse' : ''}`
            } ${
              activeView === 'settings' ? 'border-amber-400 bg-amber-50/30' : 'border-transparent group-hover:bg-slate-100'
            }`}
          >
            <div className="relative shrink-0 flex items-center justify-center">
              <img 
                src={user?.avatar || "https://picsum.photos/seed/user/100"} 
                className={`${isCollapsed ? 'w-10 h-10' : 'w-11 h-11'} rounded-full border-2 border-white shadow-md object-cover transition-all`} 
                alt="User Avatar" 
                referrerPolicy="no-referrer"
              />
              <div className={`absolute bottom-0 ${isRTL && !isCollapsed ? 'left-0' : 'right-0'} w-3 h-3 bg-emerald-500 border-2 border-white rounded-full`}></div>
            </div>
            
            {!isCollapsed && (
              <>
                <div className={`overflow-hidden flex-1 ${isRTL ? 'text-right' : 'text-left'}`}>
                  <p className="text-sm font-black text-slate-800 truncate leading-tight">
                    {user?.firstName} {user?.lastName}
                  </p>
                  <p className="text-[9px] text-slate-400 truncate uppercase font-black tracking-tighter mt-0.5">
                    {user?.id?.startsWith('g') ? (isRTL ? 'מאומת גוגל' : 'Google Verified') : (isRTL ? 'חוקר רגיל' : 'Standard Explorer')}
                  </p>
                </div>
                {onLogout && (
                  <button 
                    onClick={(e) => { e.stopPropagation(); onLogout(); }}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-rose-50 hover:text-rose-600 rounded-xl text-slate-400"
                    title={isRTL ? 'התנתק' : 'Sign Out'}
                  >
                    <span className="text-lg">🚪</span>
                  </button>
                )}
              </>
            )}
          </div>
          
          {/* Tooltip on Hover */}
          <div className="absolute left-0 bottom-full mb-3 hidden group-hover:block w-full z-50">
            <div className={`bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-xl shadow-xl animate-in fade-in slide-in-from-bottom-2 ${isRTL && !isCollapsed ? 'text-right' : 'text-center'}`}>
              {isCollapsed ? (isRTL ? 'צפה בפרופיל' : 'View Profile') : (isRTL ? 'צפה בפרופיל שלך' : 'View Your Profile')}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
