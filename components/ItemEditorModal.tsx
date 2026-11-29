
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ItineraryItem, Trip } from '../types';
import LocationAutocomplete from './LocationAutocomplete';

interface ItemEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (dayIndex: number, item: ItineraryItem, originalDayIndex?: number) => void;
  trip: Trip;
  initialDayIndex: number;
  existingItem?: ItineraryItem;
  onOpenImageSelector: (dayIndex: number, itemId: string, currentUrl: string, name: string) => void;
}

const ItemEditorModal: React.FC<ItemEditorModalProps> = ({ 
  isOpen, 
  onClose, 
  onSave, 
  trip, 
  initialDayIndex,
  existingItem,
  onOpenImageSelector
}) => {
  const [formData, setFormData] = useState({
    title: '',
    time: '',
    location: '',
    description: '',
    category: 'activity',
    cost: 0,
    dayIndex: 0,
    coordinates: undefined as { lat: number; lng: number } | undefined,
    imageUrl: ''
  });

  useEffect(() => {
    if (isOpen) {
      if (existingItem) {
        setFormData({
          title: existingItem.title,
          time: existingItem.time,
          location: existingItem.location,
          description: existingItem.description,
          category: existingItem.category,
          cost: existingItem.costEstimate || 0,
          dayIndex: initialDayIndex,
          coordinates: existingItem.coordinates,
          imageUrl: existingItem.imageUrl || ''
        });
      } else {
        setFormData({
          title: '',
          time: '09:00 AM',
          location: trip.destination,
          description: '',
          category: 'activity',
          cost: 0,
          dayIndex: initialDayIndex,
          coordinates: undefined,
          imageUrl: ''
        });
      }
    }
  }, [isOpen, existingItem, initialDayIndex, trip.destination]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newItem: ItineraryItem = {
      id: existingItem?.id || Date.now().toString(),
      title: formData.title,
      time: formData.time,
      location: formData.location,
      description: formData.description,
      category: formData.category as any,
      costEstimate: formData.cost,
      coordinates: formData.coordinates || existingItem?.coordinates,
      imageUrl: formData.imageUrl
    };
    
    // Pass originalDayIndex if we are editing, so parent knows if we moved it
    onSave(formData.dayIndex, newItem, existingItem ? initialDayIndex : undefined);
    onClose();
  };

  const categories = [
    { id: 'activity', label: 'Activity', icon: '🏃' },
    { id: 'dining', label: 'Dining', icon: '🍽️' },
    { id: 'accommodation', label: 'Lodging', icon: '🏨' },
    { id: 'transport', label: 'Transport', icon: '🚕' },
    { id: 'market', label: 'Shopping', icon: '🛍️' },
    { id: 'leisure', label: 'Relax', icon: '🧘' },
  ];

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <div>
            <h3 className="text-2xl font-black text-slate-800 tracking-tight">
              {existingItem ? 'Edit Itinerary Item' : 'Add New Activity'}
            </h3>
            <p className="text-sm font-medium text-slate-500">Customize your schedule</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-200 text-slate-500 hover:bg-slate-300 flex items-center justify-center font-bold">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-8 overflow-y-auto custom-scrollbar space-y-6">
          
          <div className="relative h-40 w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 group">
            {formData.imageUrl ? (
              <img src={formData.imageUrl} className="w-full h-full object-cover" alt="Activity" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-slate-300">
                <span className="text-3xl mb-2">🖼️</span>
                <span className="text-[10px] font-black uppercase tracking-widest">No Custom Image</span>
              </div>
            )}
            <button 
              type="button"
              onClick={() => {
                onOpenImageSelector(formData.dayIndex, existingItem?.id || 'new', formData.imageUrl, formData.title || formData.location);
              }}
              className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center text-white text-[10px] font-black uppercase tracking-widest backdrop-blur-[2px]"
            >
              Change Image
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Day</label>
              <select 
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                value={formData.dayIndex}
                onChange={(e) => setFormData({...formData, dayIndex: parseInt(e.target.value)})}
              >
                {trip.itinerary.map((day, idx) => (
                  <option key={day.day} value={idx}>Day {day.day} - {day.date}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Time</label>
              <input 
                type="text"
                placeholder="e.g. 2:00 PM"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                value={formData.time}
                onChange={(e) => setFormData({...formData, time: e.target.value})}
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Title</label>
            <input 
              type="text"
              placeholder="e.g. Dinner at Mario's"
              required
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
              value={formData.title}
              onChange={(e) => setFormData({...formData, title: e.target.value})}
            />
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Location / Address</label>
            <LocationAutocomplete 
              placeholder="e.g. 123 Main St, Rome"
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
              value={formData.location}
              context={trip.destination}
              onChange={(val, coords) => setFormData({...formData, location: val, coordinates: coords || formData.coordinates})}
            />
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Category</label>
            <div className="grid grid-cols-3 gap-2">
              {categories.map(cat => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => setFormData({...formData, category: cat.id})}
                  className={`px-2 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all flex flex-col items-center gap-1 ${
                    formData.category === cat.id 
                    ? 'bg-amber-500 border-amber-500 text-white shadow-md' 
                    : 'bg-white border-slate-100 text-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-lg">{cat.icon}</span>
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
               <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Est. Cost</label>
               <input 
                type="number"
                placeholder="0"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                value={formData.cost}
                onChange={(e) => setFormData({...formData, cost: parseFloat(e.target.value)})}
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Description / Notes</label>
            <textarea 
              rows={3}
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 font-medium text-sm focus:ring-2 focus:ring-amber-400 outline-none resize-none"
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
            />
          </div>

          <div className="pt-4 flex gap-4">
            <button 
              type="button"
              onClick={onClose}
              className="px-6 py-4 rounded-2xl font-bold text-slate-500 hover:bg-slate-50 transition-all"
            >
              Cancel
            </button>
            <button 
              type="submit"
              className="flex-1 bg-slate-900 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl hover:bg-black transition-all active:scale-[0.98]"
            >
              {existingItem ? 'Save Changes' : 'Add to Trip'}
            </button>
          </div>

        </form>
      </motion.div>
    </div>
  );
};

export default ItemEditorModal;
