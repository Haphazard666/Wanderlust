
import React, { useState, useRef, useEffect } from 'react';
import { Trip, ItineraryDay } from '../types';
import { createTripChat, generateSpeech } from '../geminiService';
import { Chat, GenerateContentResponse } from '@google/genai';
import { motion, AnimatePresence } from 'framer-motion';
import { useLanguage } from './LanguageContext';
import { useTranslation } from '../i18n';

interface Message {
  role: 'user' | 'bot';
  text: string;
  isThinking?: boolean;
}

interface ChatBotProps {
  activeTrip?: Trip;
  onUpdateItinerary?: (dayNumber: number, newDay: ItineraryDay) => void;
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

const ChatBot: React.FC<ChatBotProps> = ({ activeTrip, onUpdateItinerary }) => {
  const { language, isRTL } = useLanguage();
  const { t } = useTranslation(language);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setMessages([{ role: 'bot', text: t('concierge_intro') }]);
  }, [language]);

  useEffect(() => {
    const session = createTripChat(language, activeTrip);
    setChatSession(session);
  }, [activeTrip?.id, language]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const playAudio = async (base64: string) => {
    if (!audioEnabled) return;
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const ctx = audioContextRef.current;
      const audioBuffer = await decodeAudioData(decode(base64), ctx, 24000, 1);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.start();
    } catch (err) {
      console.error("Audio playback error", err);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const messageToSend = overrideText || input.trim();
    if (!messageToSend || !chatSession) return;

    if (!overrideText) setInput('');
    setMessages(prev => [...prev, { role: 'user', text: messageToSend }]);
    setIsTyping(true);

    let fullBotResponse = '';
    const botMessageIndex = messages.length + 1;

    // Initial placeholder for bot response
    setMessages(prev => [...prev, { role: 'bot', text: '', isThinking: true }]);

    try {
      const stream = await chatSession.sendMessageStream({ message: messageToSend });
      
      let finalResult: GenerateContentResponse | null = null;

      for await (const chunk of stream) {
        const c = chunk as GenerateContentResponse;
        finalResult = c; // Keep track of the last chunk for tool checks
        
        const chunkText = c.text;
        if (chunkText) {
          fullBotResponse += chunkText;
          setMessages(prev => {
            const updated = [...prev];
            updated[botMessageIndex] = { role: 'bot', text: fullBotResponse, isThinking: false };
            return updated;
          });
        }
      }

      // Handle Tool Calls (Functional updates)
      if (finalResult?.functionCalls && finalResult.functionCalls.length > 0) {
        setIsSyncing(true);
        for (const fc of finalResult.functionCalls) {
          if (fc.name === 'updateItineraryDay') {
            const { dayNumber, newItems } = fc.args as any;
            if (onUpdateItinerary && activeTrip) {
              const targetDay = activeTrip.itinerary.find(d => d.day === dayNumber);
              if (targetDay) {
                const updatedDay: ItineraryDay = { ...targetDay, items: newItems };
                onUpdateItinerary(dayNumber, updatedDay);
                
                const toolResponse = await chatSession.sendMessage({
                  message: [{
                    functionResponse: {
                      name: fc.name,
                      response: { result: "Success: Itinerary updated for Day " + dayNumber },
                    }
                  }]
                });

                if (toolResponse.text) {
                   setMessages(prev => [...prev, { role: 'bot', text: toolResponse.text || (isRTL ? "השינויים בוצעו!" : "Changes applied!") }]);
                   if (audioEnabled) {
                     const ttsData = await generateSpeech(toolResponse.text);
                     if (ttsData) playAudio(ttsData);
                   }
                }
              }
            }
          }
        }
        setIsSyncing(false);
      } else if (audioEnabled && fullBotResponse) {
        const ttsData = await generateSpeech(fullBotResponse);
        if (ttsData) playAudio(ttsData);
      }

    } catch (error) {
      console.error("Chat failed:", error);
      setMessages(prev => {
        const updated = [...prev];
        updated[botMessageIndex] = { role: 'bot', text: isRTL ? "מצטער, הייתה לי בעיה לעבד את זה. תוכל לנסות שנית?" : "Sorry, I had trouble processing that. Could you try again?", isThinking: false };
        return updated;
      });
    } finally {
      setIsTyping(false);
      setIsSyncing(false);
    }
  };

  const suggestions = isRTL ? [
    "החלף בין יום 1 ליום 2",
    "הוסף בית קפה לבוקר של יום 1",
    "מצא מקום נחמד לארוחת ערב ביום 3",
    "הפוך את יום 2 לרגוע יותר",
    "יש נקודות צילום מעניינות בקרבת מקום?"
  ] : [
    "Swap Day 1 and Day 2",
    "Add a coffee shop to Day 1 morning",
    "Find a nice dinner spot for Day 3",
    "Make Day 2 more relaxed",
    "Any photo spots nearby?"
  ];

  return (
    <div className={`fixed bottom-6 ${isRTL ? 'left-6' : 'right-6'} z-[200] ${isRTL ? 'font-heebo' : 'font-sans'}`}>
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className={`bg-white w-[400px] h-[600px] rounded-[3rem] shadow-2xl border border-slate-100 flex flex-col overflow-hidden mb-4 ${isRTL ? 'text-right' : 'text-left'}`}
          >
            <div className={`bg-slate-900 p-6 flex items-center justify-between text-white ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className="w-10 h-10 bg-amber-500 rounded-2xl flex items-center justify-center text-xl font-bold shadow-lg shadow-amber-500/20">✨</div>
                <div>
                  <h4 className="font-black text-lg leading-none">{t('app_name')}</h4>
                  <p className={`text-[10px] uppercase font-black text-slate-400 mt-1 tracking-widest ${isRTL ? 'text-right' : ''}`}>
                    {isRTL ? 'עוזר אישי בזמן אמת' : 'Live Concierge'}
                  </p>
                </div>
              </div>
              <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <button 
                  onClick={() => setAudioEnabled(!audioEnabled)}
                  className={`p-2 rounded-xl transition-all ${audioEnabled ? 'bg-amber-500 text-white' : 'bg-white/10 text-white/40'}`}
                  title={audioEnabled ? "Voice Enabled" : "Voice Disabled"}
                >
                  {audioEnabled ? '🔊' : '🔇'}
                </button>
                <button onClick={() => setIsOpen(false)} className="text-2xl hover:text-amber-400 transition-colors">×</button>
              </div>
            </div>

            <div 
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/30 hide-scrollbar"
            >
              {messages.map((msg, i) => (
                <motion.div 
                  initial={{ opacity: 0, x: msg.role === 'user' ? (isRTL ? -10 : 10) : (isRTL ? 10 : -10) }}
                  animate={{ opacity: 1, x: 0 }}
                  key={i} 
                  className={`flex ${msg.role === 'user' ? (isRTL ? 'justify-start' : 'justify-end') : (isRTL ? 'justify-end' : 'justify-start')}`}
                >
                  <div className={`max-w-[85%] px-4 py-3 rounded-[1.5rem] text-sm font-medium leading-relaxed ${
                    msg.role === 'user' 
                    ? 'bg-amber-500 text-white shadow-lg shadow-amber-500/10 ' + (isRTL ? 'rounded-tl-none' : 'rounded-tr-none') 
                    : 'bg-white text-slate-700 border border-slate-100 shadow-sm ' + (isRTL ? 'rounded-tr-none' : 'rounded-tl-none')
                  }`}>
                    {msg.isThinking ? (
                      <div className="flex gap-1 py-1">
                        <span className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-pulse"></span>
                        <span className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-pulse [animation-delay:0.2s]"></span>
                        <span className="w-1.5 h-1.5 bg-slate-200 rounded-full animate-pulse [animation-delay:0.4s]"></span>
                      </div>
                    ) : (
                      msg.text
                    )}
                  </div>
                </motion.div>
              ))}
              
              {isSyncing && (
                <div className="flex justify-center">
                  <div className="bg-teal-50 text-teal-700 text-[10px] font-black uppercase px-4 py-2 rounded-full border border-teal-100 animate-pulse">
                    ⚡ {isRTL ? 'מעדכן את ההרפתקה שלך...' : 'Modifying your adventure...'}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-white border-t border-slate-50">
              <div className={`flex flex-wrap gap-2 mb-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                {suggestions.map((s, idx) => (
                  <button 
                    key={idx}
                    onClick={() => handleSend(s)}
                    className="text-[10px] font-bold text-slate-500 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-full hover:bg-amber-50 hover:border-amber-200 hover:text-amber-700 transition-all"
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className={`flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-100 group focus-within:border-amber-400 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                <input 
                  type="text" 
                  placeholder={t('chat_placeholder')}
                  className={`flex-1 bg-transparent border-none focus:ring-0 px-2 text-sm font-medium ${isRTL ? 'text-right' : ''}`}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                />
                <button 
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isTyping}
                  className="bg-slate-900 text-white w-10 h-10 rounded-xl flex items-center justify-center hover:bg-black disabled:opacity-30 transition-all active:scale-95"
                >
                  {isTyping ? '...' : (isRTL ? '←' : '➔')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button 
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-16 h-16 rounded-[2rem] flex items-center justify-center text-white text-3xl shadow-2xl transition-all duration-300 group relative ${isOpen ? 'bg-slate-900' : 'bg-amber-500 shadow-amber-500/30'}`}
      >
        <span className={`${isOpen ? 'rotate-90' : 'group-hover:rotate-12'} transition-transform`}>
          {isOpen ? '×' : '💬'}
        </span>
        {!isOpen && (
          <div className={`absolute -top-1 ${isRTL ? '-left-1' : '-right-1'} w-5 h-5 bg-teal-500 border-4 border-white rounded-full animate-pulse`}></div>
        )}
      </motion.button>
    </div>
  );
};

export default ChatBot;
