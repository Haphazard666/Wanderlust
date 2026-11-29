
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface CustomDialogProps {
  isOpen: boolean;
  type: 'alert' | 'confirm';
  title: string;
  message: string;
  onClose: () => void;
  onConfirm?: () => void;
}

const CustomDialog: React.FC<CustomDialogProps> = ({ 
  isOpen, 
  type, 
  title, 
  message, 
  onClose, 
  onConfirm 
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
          />
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative bg-white rounded-[2.5rem] w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="p-10 text-center">
              <div className="flex justify-center mb-6">
                <div className={`w-20 h-20 rounded-3xl flex items-center justify-center text-4xl ${type === 'confirm' ? 'bg-amber-100 text-amber-500' : 'bg-slate-100 text-slate-500'}`}>
                  {type === 'confirm' ? '❓' : '💡'}
                </div>
              </div>
              <h3 className="text-2xl font-black text-slate-800 mb-3 tracking-tight">{title}</h3>
              <p className="text-slate-500 font-medium leading-relaxed mb-8">
                {message}
              </p>
              
              <div className="flex flex-col gap-3">
                {type === 'confirm' ? (
                  <>
                    <button 
                      onClick={onConfirm}
                      className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-black transition-all active:scale-[0.98]"
                    >
                      Confirm Action
                    </button>
                    <button 
                      onClick={onClose}
                      className="w-full bg-slate-100 text-slate-500 py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-slate-200 transition-all active:scale-[0.98]"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button 
                    onClick={onClose}
                    className="w-full bg-amber-500 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-amber-600 transition-all active:scale-[0.98] shadow-lg shadow-amber-100"
                  >
                    Got it
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CustomDialog;
