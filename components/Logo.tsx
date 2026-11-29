
import React from 'react';

export const Logo: React.FC<{ className?: string; size?: number }> = ({ className = '', size = 48 }) => {
  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 512 512" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Background Rounded Square (Orange) */}
      <rect width="512" height="512" rx="120" fill="#f97316" />
      
      {/* Shield/Badge Base (Dark Blue) */}
      <path 
        d="M256 460C256 460 380 400 380 256V120H132V256C132 400 256 460 256 460Z" 
        fill="#1e293b" 
      />
      
      {/* Mountains */}
      <path 
        d="M300 200L350 250H250L300 200Z" 
        fill="white" 
      />
      <path 
        d="M330 180L380 250H280L330 180Z" 
        fill="#e2e8f0" 
      />
      
      {/* River (Teal) */}
      <path 
        d="M132 250C132 250 200 320 256 320C312 320 380 250 380 250V400C380 400 312 430 256 430C200 430 132 400 132 400V250Z" 
        fill="#0891b2" 
      />
      
      {/* Winding River Details */}
      <path 
        d="M380 280C340 310 280 340 256 340C232 340 172 310 132 280" 
        stroke="#1e293b" 
        strokeWidth="12" 
        strokeLinecap="round"
      />
      
      {/* Compass (Orange Circle) */}
      <circle cx="180" cy="180" r="100" fill="#f97316" stroke="#1e293b" strokeWidth="8"/>
      <circle cx="180" cy="180" r="75" fill="#fef3c7" />
      
      {/* Compass Star (AI) */}
      <path 
        d="M180 120L190 170L240 180L190 190L180 240L170 190L120 180L170 170L180 120Z" 
        fill="#f97316" 
      />
      <text 
        x="180" 
        y="192" 
        textAnchor="middle" 
        fill="white" 
        style={{ fontSize: '40px', fontWeight: 'bold', fontFamily: 'sans-serif' }}
      >
        AI
      </text>
      
      {/* Sparkles */}
      <circle cx="360" cy="120" r="8" fill="white" />
      <path d="M360 100V140M340 120H380" stroke="white" strokeWidth="4" />
    </svg>
  );
};

export const LogoHorizontal: React.FC<{ className?: string; height?: number }> = ({ className = '', height = 40 }) => {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <Logo size={height} />
      <div className="flex flex-col">
        <h1 className="text-2xl font-black text-[#1e293b] tracking-tighter leading-none" style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}>WANDERERLUST</h1>
        <p className="text-[10px] uppercase font-bold text-[#f97316] tracking-[0.2em] mt-0.5" style={{ fontFamily: 'Outfit, sans-serif' }}>AI-Powered Travel Planning</p>
      </div>
    </div>
  );
};
