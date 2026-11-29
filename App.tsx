
import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import TripCard from './components/TripCard';
import ExpenseView from './components/ExpenseView';
import NearbySuggestions from './components/NearbySuggestions';
import CreateTripModal from './components/CreateTripModal';
import ChatBot from './components/ChatBot';
import LiveMapView from './components/LiveMapView';
import AuthView from './components/AuthView';
import ProfileView from './components/ProfileView';
import CustomDialog from './components/CustomDialog';
import ItemEditorModal from './components/ItemEditorModal';
import ImageSelectionModal from './components/ImageSelectionModal';
import ExportTripModal from './components/ExportTripModal';
import EditTripModal from './components/EditTripModal';
import ItineraryMap from './components/ItineraryMap';
import { PlaceImage } from './components/PlaceImage';
import { Logo } from './components/Logo';
import { Trip, User, ItineraryDay, ItineraryItem, Expense } from './types';
import { generateTripItinerary, modifyItineraryDay, analyzeDocument, generateTripCoverImage, generateAIImage } from './geminiService';
import { auth, db, storage, handleFirestoreError, OperationType, isFirebaseConfigured } from './firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, doc, setDoc, getDoc, onSnapshot, query, where, deleteDoc, or } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, uploadString } from 'firebase/storage';

import { useLanguage } from './components/LanguageContext';
import { useTranslation } from './i18n';

const App: React.FC = () => {
  const { language, isRTL } = useLanguage();
  const { t } = useTranslation(language);
  const [user, setUser] = useState<User | null>(null);
  const [hasKey, setHasKey] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [activeView, setActiveView] = useState('dashboard');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // --- HELPER: Image Processing (Base64 -> Firebase Storage) ---
  const compressBase64 = async (base64: string, maxWidth = 300, quality = 0.4): Promise<string> => {
    return new Promise((resolve) => {
      if (base64.length < 30000) return resolve(base64); // Already small
      
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = (maxWidth / width) * height;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        // Using JPEG for better compression
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(base64); // Fallback to original
      img.src = base64;
    });
  };

  const processImage = async (url: string, prefix: string): Promise<string> => {
    if (!url || !url.startsWith('data:image')) return url;
    
    // In this preview environment, Firebase Storage CORS often blocks preflight requests.
    // To ensure reliability for the user, we will compress the images aggressively 
    // and save them directly as Base64 in Firestore.
    // A 400px JPEG at 0.5 quality is usually ~15-20KB, easily fitting the 1MB document limit.
    const compressedImage = await compressBase64(url, 400, 0.5);
    
    // We skip the Storage upload attempt entirely to avoid the CORS network errors 
    // that break the service worker and UI.
    return compressedImage;
  };

  const processTripImages = async (trip: Trip): Promise<Trip> => {
    const updatedTrip = { ...trip };
    
    // Process cover image
    if (updatedTrip.coverImageUrl?.startsWith('data:image')) {
      updatedTrip.coverImageUrl = await processImage(updatedTrip.coverImageUrl, `trips/${updatedTrip.id}/cover`);
    }
    
    // Process itinerary item images
    const newItinerary = await Promise.all(updatedTrip.itinerary.map(async (day) => {
      const newItems = await Promise.all(day.items.map(async (item) => {
        if (item.imageUrl?.startsWith('data:image')) {
          const uploadedUrl = await processImage(item.imageUrl, `trips/${updatedTrip.id}/items`);
          return { ...item, imageUrl: uploadedUrl };
        }
        return item;
      }));
      return { ...day, items: newItems };
    }));
    
    updatedTrip.itinerary = newItinerary;
    return updatedTrip;
  };

  const saveTrip = async (trip: Trip, showAlertOnSuccess?: boolean) => {
    try {
      const processedTrip = await processTripImages(trip);
      if (user?.id.startsWith('guest_') || !auth.currentUser) {
        setTrips(prev => {
          const idx = prev.findIndex(t => t.id === processedTrip.id);
          const updated = idx >= 0 ? prev.map(t => t.id === processedTrip.id ? processedTrip : t) : [processedTrip, ...prev];
          try { localStorage.setItem('wandererlust_guest_trips', JSON.stringify(updated)); } catch {}
          return updated;
        });
        if (showAlertOnSuccess) {
          showAlert('Success', 'Trip details updated successfully!');
        }
        return processedTrip;
      }
      const tripDocRef = doc(db, 'trips', processedTrip.id);
      await setDoc(tripDocRef, {
        ...processedTrip,
        itinerary: JSON.stringify(processedTrip.itinerary),
        expenses: JSON.stringify(processedTrip.expenses),
        documents: JSON.stringify(processedTrip.documents),
      });
      if (showAlertOnSuccess) {
        showAlert('Success', 'Trip details updated successfully!');
      }
      return processedTrip;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `trips/${trip.id}`);
      throw error;
    }
  };
  const [activeTab, setActiveTab] = useState('itinerary');
  const [dayEditInstruction, setDayEditInstruction] = useState<{ [key: number]: string }>({});
  const [isUpdatingDay, setIsUpdatingDay] = useState<{ [key: number]: boolean }>({});
  const [analyzedDocText, setAnalyzedDocText] = useState<string | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [dashboardSearch, setDashboardSearch] = useState('');

  // Editor State
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    dayIndex: number;
    item?: ItineraryItem;
  }>({
    isOpen: false,
    dayIndex: 0
  });

  // Image Modal State
  const [imageModalState, setImageModalState] = useState<{
    isOpen: boolean;
    tripId: string | null;
    itemId: string | null;
    dayIndex: number | null;
    currentUrl: string;
    tripName: string;
    destination: string;
  }>({
    isOpen: false,
    tripId: null,
    itemId: null,
    dayIndex: null,
    currentUrl: '',
    tripName: '',
    destination: ''
  });
  
  // Trip Name Edit State
  const [isEditingTripName, setIsEditingTripName] = useState(false);
  const [editingTripName, setEditingTripName] = useState('');

  // Dialog State
  const [dialog, setDialog] = useState<{
    isOpen: boolean;
    type: 'alert' | 'confirm';
    title: string;
    message: string;
    onConfirm?: () => void;
  }>({
    isOpen: false,
    type: 'alert',
    title: '',
    message: ''
  });

  const showAlert = (title: string, message: string) => {
    setDialog({ isOpen: true, type: 'alert', title, message });
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void) => {
    setDialog({ isOpen: true, type: 'confirm', title, message, onConfirm });
  };

  const closeDialog = () => {
    setDialog(prev => ({ ...prev, isOpen: false }));
  };

  const activeTrip = trips.find(t => t.id === activeTripId);
  const [selectedDay, setSelectedDay] = useState(1);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const toggleItemExpansion = (itemId: string) => {
    setExpandedItems(prev => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const getTimeOfDay = (time: string) => {
    const hour = parseInt(time.split(':')[0]);
    const isPM = time.toLowerCase().includes('pm');
    const normalizedHour = isPM && hour !== 12 ? hour + 12 : (!isPM && hour === 12 ? 0 : hour);
    
    if (normalizedHour < 12) return 'Morning';
    if (normalizedHour < 17) return 'Afternoon';
    return 'Evening';
  };

  const getTimeIcon = (timeOfDay: string) => {
    switch (timeOfDay) {
      case 'Morning': return '🌅';
      case 'Afternoon': return '☀️';
      case 'Evening': return '🌙';
      default: return '📍';
    }
  };

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setIsAuthReady(true);
      setIsInitializing(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const fallbackUser: User = {
          id: firebaseUser.uid,
          email: firebaseUser.email || 'traveler@wandererlust.ai',
          firstName: firebaseUser.displayName?.split(' ')[0] || 'Traveler',
          lastName: firebaseUser.displayName?.split(' ').slice(1).join(' ') || '',
          interests: [],
          ...(firebaseUser.photoURL ? { avatar: firebaseUser.photoURL } : { avatar: `https://picsum.photos/seed/${firebaseUser.uid}/100` })
        };
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);
          
          if (userDoc.exists()) {
            setUser({ ...fallbackUser, ...(userDoc.data() as User) });
          } else {
            await setDoc(userDocRef, fallbackUser);
            setUser(fallbackUser);
          }
        } catch (error) {
          console.error("Firestore user fetch/create error:", error);
          setUser(fallbackUser);
        }
      } else {
        setUser(null);
        setTrips([]);
      }
      setIsAuthReady(true);
      setIsInitializing(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;

    if (user.id.startsWith('guest_') || !auth.currentUser) {
      try {
        const local = localStorage.getItem('wandererlust_guest_trips');
        if (local) setTrips(JSON.parse(local));
      } catch {}
      return;
    }

    const q = query(
      collection(db, 'trips'), 
      or(
        where('creatorId', '==', user.id),
        where('collaborators', 'array-contains', user.email)
      )
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedTrips: Trip[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        fetchedTrips.push({
          ...data,
          itinerary: JSON.parse(data.itinerary || '[]'),
          expenses: JSON.parse(data.expenses || '[]'),
          documents: JSON.parse(data.documents || '[]'),
          collaborators: data.collaborators || [],
          interests: data.interests || []
        } as Trip);
      });
      setTrips(fetchedTrips);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'trips');
    });

    return () => unsubscribe();
  }, [isAuthReady, user]);

  useEffect(() => {
    const initializeApp = async () => {
      if (typeof (window as any).aistudio !== 'undefined') {
        const keySelected = await (window as any).aistudio.hasSelectedApiKey();
        setHasKey(keySelected);
      } else {
        setHasKey(true);
      }
    };

    initializeApp();
  }, []);

  const handleLogin = async (userData: User) => {
    setUser(userData);
    try {
      const cleanData: Record<string, any> = {};
      Object.entries(userData).forEach(([k, v]) => {
        if (v !== undefined) cleanData[k] = v;
      });
      const userDocRef = doc(db, 'users', userData.id);
      await setDoc(userDocRef, cleanData, { merge: true });
    } catch (error) {
      console.warn("Could not save user profile to Firestore:", error);
    }
  };

  const handleUpdateUser = async (updatedUser: User) => {
    try {
      const userDocRef = doc(db, 'users', updatedUser.id);
      await setDoc(userDocRef, updatedUser);
      setUser(updatedUser);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${updatedUser.id}`);
    }
  };

  const handleKeySelected = () => {
    setHasKey(true);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      if (typeof (window as any).aistudio !== 'undefined') {
        setHasKey(false);
      }
      setActiveView('dashboard');
      setActiveTripId(null);
    } catch (error) {
      console.error("Logout error", error);
    }
  };

  const handleCreateTrip = async (formData: any) => {
    setIsGenerating(true);
    try {
      const result = await generateTripItinerary(
        formData.destination, 
        formData.budget, 
        formData.pace, 
        formData.interests,
        formData.dates,
        formData.customInstructions,
        formData.travelers,
        formData.travelerType,
        formData.transportationPreferences,
        formData.language || language, // Use passed language or current app language
        formData.coordinates
      );
      
      const newTrip: Trip = {
        id: Date.now().toString(),
        creatorId: user?.id || 'guest',
        creatorAvatar: user?.avatar || '',
        name: formData.tripName || (formData.language === 'he' || language === 'he' ? `הרפתקה ב${formData.destination}` : `Adventure in ${formData.destination}`),
        destination: formData.destination,
        startDate: result.startDate, 
        endDate: result.endDate,     
        budget: formData.budget,
        pace: formData.pace,
        interests: formData.interests,
        itinerary: result.itinerary,
        expenses: [],
        collaborators: [user?.email || ''],
        documents: [],
        customInstructions: formData.customInstructions,
        coverImageUrl: formData.coverImageUrl || '',
        travelers: formData.travelers,
        travelerType: formData.travelerType,
        transportationPreferences: formData.transportationPreferences
      };

      await saveTrip(newTrip);

      setActiveTripId(newTrip.id);
      setIsModalOpen(false);
      setActiveView('trip-detail');
    } catch (error) {
      console.error("AI Generation failed", error);
      showAlert("AI Engine Halted", "Wandererlust AI was unable to generate this itinerary. Please try a different destination or refine your constraints.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateTripImage = (tripId: string) => {
    const trip = trips.find(t => t.id === tripId);
    if (trip) {
      setImageModalState({
        isOpen: true,
        tripId: trip.id,
        itemId: null,
        dayIndex: null,
        currentUrl: trip.coverImageUrl || '',
        tripName: trip.name,
        destination: trip.destination
      });
    }
  };

  const handleOpenItemImageSelector = (dayIndex: number, itemId: string, currentUrl: string, name: string) => {
    if (!activeTrip) return;
    setImageModalState({
      isOpen: true,
      tripId: activeTrip.id,
      itemId: itemId,
      dayIndex: dayIndex,
      currentUrl: currentUrl,
      tripName: name,
      destination: activeTrip.destination
    });
  };

  const handleSaveCoverImage = async (url: string) => {
    if (imageModalState.itemId) {
      // If we are selecting an image for an item
      if (editorState.isOpen) {
        // If editor is open, update the editor state
        setEditorState(prev => ({
          ...prev,
          item: prev.item 
            ? { ...prev.item, imageUrl: url } 
            : { 
                id: 'new', 
                title: imageModalState.tripName, 
                time: '09:00 AM', 
                location: imageModalState.destination, 
                category: 'activity', 
                description: '', 
                imageUrl: url 
              }
        }));
      } else if (activeTrip && imageModalState.dayIndex !== null) {
        // If editor is NOT open, update the item directly in the trip and save to Firestore
        const newItinerary = [...activeTrip.itinerary];
        const day = newItinerary[imageModalState.dayIndex];
        if (day) {
          const itemIndex = day.items.findIndex(i => i.id === imageModalState.itemId);
          if (itemIndex !== -1) {
            day.items[itemIndex] = { ...day.items[itemIndex], imageUrl: url };
            const updatedTrip = { ...activeTrip, itinerary: newItinerary };
            await saveTrip(updatedTrip);
          }
        }
      }
    } else if (imageModalState.tripId) {
      const trip = trips.find(t => t.id === imageModalState.tripId);
      if (trip) {
        const updatedTrip = { ...trip, coverImageUrl: url };
        await saveTrip(updatedTrip);
      }
    }
    setImageModalState(prev => ({ ...prev, isOpen: false }));
  };

  const handleUpdateTrip = async (updatedTrip: Trip) => {
    await saveTrip(updatedTrip, true);
  };

  const handleSaveTripName = async () => {
    if (!activeTrip || !editingTripName.trim()) return;
    
    const updatedTrip = { ...activeTrip, name: editingTripName.trim() };
    await handleUpdateTrip(updatedTrip);
    setIsEditingTripName(false);
  };

  const parseTime = (timeStr: string) => {
    const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!match) return 0;
    let [_, h, m, ampm] = match;
    let hours = parseInt(h);
    const minutes = parseInt(m);
    if (ampm.toUpperCase() === 'PM' && hours < 12) hours += 12;
    if (ampm.toUpperCase() === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  };

  // Logic to save items (Add, Edit, Move)
  const handleSaveItem = async (targetDayIndex: number, item: ItineraryItem, originalDayIndex?: number) => {
    if (!activeTrip) return;

    let newItinerary = [...activeTrip.itinerary];
    
    // If moving item from another day
    if (originalDayIndex !== undefined && originalDayIndex !== targetDayIndex) {
      // Remove from old day
      newItinerary[originalDayIndex] = {
        ...newItinerary[originalDayIndex],
        items: newItinerary[originalDayIndex].items.filter(i => i.id !== item.id)
      };
      // Add to new day
      newItinerary[targetDayIndex] = {
        ...newItinerary[targetDayIndex],
        items: [...newItinerary[targetDayIndex].items, item].sort((a, b) => parseTime(a.time) - parseTime(b.time))
      };
    } 
    // If editing in same day
    else if (originalDayIndex !== undefined && originalDayIndex === targetDayIndex) {
       newItinerary[targetDayIndex] = {
         ...newItinerary[targetDayIndex],
         items: newItinerary[targetDayIndex].items.map(i => i.id === item.id ? item : i).sort((a, b) => parseTime(a.time) - parseTime(b.time))
       };
    }
    // If adding new item
    else {
      newItinerary[targetDayIndex] = {
        ...newItinerary[targetDayIndex],
        items: [...newItinerary[targetDayIndex].items, item].sort((a, b) => parseTime(a.time) - parseTime(b.time))
      };
    }

    const updatedTrip = { ...activeTrip, itinerary: newItinerary };
    await saveTrip(updatedTrip);
  };

  const handleDeleteItem = (dayIndex: number, itemId: string) => {
    if (!activeTrip) return;
    
    showConfirm("Remove Activity?", "Are you sure you want to remove this item from your itinerary?", async () => {
      const newItinerary = [...activeTrip.itinerary];
      newItinerary[dayIndex] = {
        ...newItinerary[dayIndex],
        items: newItinerary[dayIndex].items.filter(i => i.id !== itemId)
      };
      const updatedTrip = { ...activeTrip, itinerary: newItinerary };
      await saveTrip(updatedTrip);
      closeDialog();
    });
  };

  // Called from NearbySuggestions
  const handleAddItemToTrip = (dayNumber: number, item: Omit<ItineraryItem, 'id'>) => {
    if (!activeTrip) return;
    
    const dayIndex = activeTrip.itinerary.findIndex(d => d.day === dayNumber);
    if (dayIndex === -1) return;

    const newItem: ItineraryItem = {
      ...item,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5)
    };
    
    handleSaveItem(dayIndex, newItem);
    showAlert("Item Added", `Successfully pinned ${item.title} to Day ${dayNumber}.`);
  };

  const handleMagicEdit = async (dayIndex: number) => {
    if (!activeTrip || !dayEditInstruction[dayIndex]) return;

    setIsUpdatingDay({ ...isUpdatingDay, [dayIndex]: true });
    try {
      const updatedDay = await modifyItineraryDay(
        activeTrip.itinerary[dayIndex],
        dayEditInstruction[dayIndex],
        activeTrip.destination,
        activeTrip.customInstructions,
        language // Pass current language for AI modification
      );

      const newItinerary = [...activeTrip.itinerary];
      newItinerary[dayIndex] = updatedDay;
      const updatedTrip = { ...activeTrip, itinerary: newItinerary };
      await saveTrip(updatedTrip);
      setDayEditInstruction({ ...dayEditInstruction, [dayIndex]: '' });
    } catch (error) {
      console.error("Day update failed", error);
      showAlert("Logic Error", "Magic Edit failed to compute. Please try a more specific request.");
    } finally {
      setIsUpdatingDay({ ...isUpdatingDay, [dayIndex]: false });
    }
  };

  const handleApplyOptimization = async (dayNumber: number, optimizedItems: ItineraryItem[]) => {
    if (!activeTrip) return;
    
    const newItinerary = activeTrip.itinerary.map(day => 
      day.day === dayNumber ? { ...day, items: optimizedItems } : day
    );
    const updatedTrip = { ...activeTrip, itinerary: newItinerary };
    await saveTrip(updatedTrip);
  };

  const handleChatItineraryUpdate = async (dayNumber: number, newDay: ItineraryDay) => {
    if (!activeTrip) return;
  
    const newItinerary = activeTrip.itinerary.map(d => d.day === dayNumber ? newDay : d);
    const updatedTrip = { ...activeTrip, itinerary: newItinerary };
    await saveTrip(updatedTrip);
  };

  const handleExpenseAdd = async (expense: Omit<Expense, 'id'>) => {
    if (!activeTrip) return;
    
    const newExpense: Expense = {
      ...expense,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5)
    };
    
    const newExpenses = [...activeTrip.expenses, newExpense];
    const updatedTrip = { ...activeTrip, expenses: newExpenses };
    await saveTrip(updatedTrip);
  };

  const [isCollabModalOpen, setIsCollabModalOpen] = useState(false);
  const [newCollabEmail, setNewCollabEmail] = useState('');

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip || !newCollabEmail) return;

    if (activeTrip.collaborators.includes(newCollabEmail)) {
      showAlert("Already Added", "This user is already a collaborator.");
      return;
    }

    const newCollaborators = [...activeTrip.collaborators, newCollabEmail];
    const updatedTrip = { ...activeTrip, collaborators: newCollaborators };
    await saveTrip(updatedTrip);
    setIsCollabModalOpen(false);
    setNewCollabEmail('');
    showAlert("Success", "Collaborator added successfully.");
  };

  const handleRemoveCollaborator = async (email: string) => {
    if (!activeTrip) return;

    showConfirm("Remove Collaborator?", `Are you sure you want to remove ${email}?`, async () => {
      const newCollaborators = activeTrip.collaborators.filter(c => c !== email);
      const updatedTrip = { ...activeTrip, collaborators: newCollaborators };
      await saveTrip(updatedTrip);
      closeDialog();
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeTrip) return;

    const storageRef = ref(storage, `trips/${activeTrip.id}/documents/${Date.now()}_${file.name}`);
    const uploadTask = uploadBytesResumable(storageRef, file);

    setUploadProgress(0);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        setUploadProgress(progress);
      },
      (error) => {
        console.error("Upload failed", error);
        showAlert("Upload Error", "Failed to upload document. Please try again.");
        setUploadProgress(null);
      },
      async () => {
        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
        
        const newDoc = {
          id: Date.now().toString(),
          name: file.name,
          url: downloadURL,
          type: file.type
        };

        const newDocuments = [...activeTrip.documents, newDoc];
        const updatedTrip = { ...activeTrip, documents: newDocuments };
        await saveTrip(updatedTrip);
        showAlert("Success", "Document uploaded successfully.");
        setUploadProgress(null);
      }
    );
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!activeTrip) return;
    
    showConfirm("Delete Document?", "Are you sure you want to remove this document?", async () => {
      const newDocuments = activeTrip.documents.filter(d => d.id !== docId);
      const updatedTrip = { ...activeTrip, documents: newDocuments };
      await saveTrip(updatedTrip);
      closeDialog();
    });
  };
  const handleDocAnalyze = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      setAnalyzedDocText("AI is reading your document...");
      try {
        const result = await analyzeDocument(base64, file.type);
        setAnalyzedDocText(result);
      } catch (error) {
        setAnalyzedDocText("Failed to analyze. Ensure it's a clear image of a travel document.");
        showAlert("Optical Scan Failed", "Gemini could not parse this document clearly. Please upload a higher resolution image.");
      }
    };
    reader.readAsDataURL(file);
  };

  const deleteTrip = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    showConfirm(
      "Discard Expedition?", 
      "Are you sure you want to permanently delete this trip plan? This action cannot be undone.",
      async () => {
        if (user?.id.startsWith('guest_') || !auth.currentUser) {
          setTrips(prev => {
            const updated = prev.filter(t => t.id !== id);
            try { localStorage.setItem('wandererlust_guest_trips', JSON.stringify(updated)); } catch {}
            return updated;
          });
          if (activeTripId === id) setActiveView('dashboard');
          closeDialog();
          return;
        }
        try {
          await deleteDoc(doc(db, 'trips', id));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `trips/${id}`);
        }
        if (activeTripId === id) setActiveView('dashboard');
        closeDialog();
      }
    );
  };

  const getItemIcon = (category: string) => {
    switch(category) {
      case 'dining': return '🍽️';
      case 'accommodation': return '🏨';
      case 'market': return '🛍️';
      case 'leisure': return '🏖️';
      case 'transport': return '🚕';
      default: return '🗺️';
    }
  };

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="flex flex-col items-center gap-6">
          <Logo size={80} className="animate-pulse shadow-2xl rounded-3xl" />
          <p className="text-amber-500 font-black text-xs uppercase tracking-widest animate-pulse">Initializing Wandererlust AI...</p>
        </div>
      </div>
    );
  }

  if (!user || !hasKey) {
    return (
      <AuthView 
        onLogin={handleLogin} 
        onKeySelected={handleKeySelected} 
        isUserLoggedIn={!!user} 
        isKeySelected={hasKey}
        user={user}
      />
    );
  }

  const filteredTrips = trips.filter(t => 
    t.name.toLowerCase().includes(dashboardSearch.toLowerCase()) || 
    t.destination.toLowerCase().includes(dashboardSearch.toLowerCase())
  );

  const renderDashboard = () => (
    <div className={`p-6 lg:p-12 max-w-7xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500 ${isRTL ? 'text-right' : 'text-left'}`}>
      <div className={`flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12 ${isRTL ? 'flex-row-reverse' : ''}`}>
        <div>
          <h2 className="text-4xl font-black text-slate-800 tracking-tight text-balance">{t('my_trips')}</h2>
          <p className="text-slate-500 font-medium mt-1">
            {isRTL ? `מוזמן להוסיף פרק חדש לסיפור שלך, ${user.firstName}?` : `Ready to add a new chapter to your story, ${user.firstName}?`}
          </p>
        </div>
        <div className={`flex flex-col sm:flex-row items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div className="relative w-full sm:w-72">
            <input 
              type="text" 
              placeholder={isRTL ? 'חפש בין הטיולים שלך...' : 'Search your trips...'}
              className={`w-full ${isRTL ? 'pr-12 pl-4' : 'pl-12 pr-4'} py-4 rounded-[1.5rem] bg-white border border-slate-100 shadow-sm focus:outline-none focus:ring-4 focus:ring-amber-400/10 focus:border-amber-400 transition-all font-bold text-sm ${isRTL ? 'text-right' : ''}`}
              value={dashboardSearch}
              onChange={(e) => setDashboardSearch(e.target.value)}
            />
            <span className={`absolute top-1/2 -translate-y-1/2 text-xl ${isRTL ? 'right-5' : 'left-5'}`}>🔍</span>
          </div>
          <button 
            onClick={() => setIsModalOpen(true)}
            className={`w-full sm:w-auto bg-amber-500 text-white px-8 py-4 rounded-[1.5rem] font-black hover:bg-amber-600 transition-all flex items-center justify-center gap-3 shadow-xl shadow-amber-100 active:scale-95 ${isRTL ? 'flex-row-reverse' : ''}`}
          >
            <span className="text-2xl">+</span> {isRTL ? 'התחל תכנון AI חדש' : 'Start New AI Plan'}
          </button>
        </div>
      </div>

      {trips.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-slate-50 rounded-[3rem] border-2 border-dashed border-slate-200">
          <div className="text-7xl mb-6">🏜️</div>
          <h3 className="text-2xl font-black text-slate-800">{isRTL ? 'העולם מחכה' : 'The world is waiting'}</h3>
          <p className="text-slate-500 mb-8 max-w-xs text-center">
            {isRTL ? 'עדיין לא תכננת שום הרפתקה.' : "You haven't planned any adventures yet."}
          </p>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="bg-slate-800 text-white px-8 py-3 rounded-2xl font-bold hover:bg-slate-900 transition-all"
          >
            {isRTL ? 'צור את הטיול הראשון שלי' : 'Create My First Trip'}
          </button>
        </div>
      ) : filteredTrips.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-slate-400 font-bold">
            {isRTL ? 'לא נמצאו טיולים התואמים לחיפוש שלך. נסה מילה אחרת!' : 'No trips match your search. Try a different keyword!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
          {filteredTrips.map(trip => (
            <div key={trip.id} className="relative group">
              <TripCard 
                trip={trip} 
                onClick={() => {
                  setActiveTripId(trip.id);
                  setActiveView('trip-detail');
                }}
                onChangeImage={() => handleUpdateTripImage(trip.id)}
              />
              <button 
                onClick={(e) => deleteTrip(e, trip.id)}
                className={`absolute top-4 ${isRTL ? 'left-4' : 'right-4'} w-8 h-8 bg-black/20 hover:bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all backdrop-blur-md`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderTripDetail = () => {
    if (!activeTrip) return null;
    
    const currentDayData = activeTrip.itinerary.find(d => d.day === selectedDay) || activeTrip.itinerary[0];
    const groupedItems = currentDayData.items.reduce((acc, item) => {
      const tod = getTimeOfDay(item.time);
      if (!acc[tod]) acc[tod] = [];
      acc[tod].push(item);
      return acc;
    }, {} as Record<string, ItineraryItem[]>);

    const timeOrder = isRTL ? ['Evening', 'Afternoon', 'Morning'] : ['Morning', 'Afternoon', 'Evening'];
    const translatedTOD = (tod: string) => {
      if (language === 'he') {
        switch(tod) {
          case 'Morning': return 'בוקר';
          case 'Afternoon': return 'צהריים';
          case 'Evening': return 'ערב';
          default: return tod;
        }
      }
      return tod;
    };

    return (
      <div className={`min-h-screen bg-[#f8f9fa] animate-in fade-in duration-500 ${isRTL ? 'font-heebo' : 'font-sans'}`}>
        {/* --- CINEMATIC HEADER --- */}
        <div className="h-[45vh] relative overflow-hidden">
          <img 
            key={activeTrip.coverImageUrl}
            src={activeTrip.coverImageUrl || `https://picsum.photos/seed/${encodeURIComponent(activeTrip.destination || 'travel')}/1600/900`} 
            className="w-full h-full object-cover scale-105" 
            alt={activeTrip.destination}
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          
          <div className={`absolute top-8 ${isRTL ? 'right-8' : 'left-8'}`}>
             <button 
              onClick={() => setActiveView('dashboard')}
              className={`bg-white/10 backdrop-blur-md px-5 py-2.5 rounded-2xl text-white hover:bg-white/20 text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 border border-white/20 ${isRTL ? 'flex-row-reverse' : ''}`}
            >
              {isRTL ? 'משלחות ←' : '← Expeditions'}
            </button>
          </div>

          <div className={`absolute top-8 ${isRTL ? 'left-8' : 'right-8'} flex gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <button 
              onClick={() => handleUpdateTripImage(activeTrip.id)}
              className={`bg-white/10 backdrop-blur-md px-5 py-2.5 rounded-2xl text-white hover:bg-white/20 text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 border border-white/20 ${isRTL ? 'flex-row-reverse' : ''}`}
            >
              📷 {isRTL ? 'שנה תמונת נושא' : 'Change Cover'}
            </button>
            <button 
              onClick={() => setIsEditModalOpen(true)}
              className={`bg-white/10 backdrop-blur-md px-5 py-2.5 rounded-2xl text-white hover:bg-white/20 text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 border border-white/20 ${isRTL ? 'flex-row-reverse' : ''}`}
            >
              ⚙️ {isRTL ? 'ערוך טיול' : 'Edit Trip'}
            </button>
          </div>

          <div className={`absolute bottom-12 left-8 right-8 lg:left-16 lg:right-16 ${isRTL ? 'text-right' : 'text-left'}`}>
            <div className="max-w-screen-2xl mx-auto">
              <div className={`flex items-center gap-3 mb-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <span className={`bg-white/20 backdrop-blur-md px-3 py-1 rounded-lg text-[10px] font-black text-white uppercase tracking-widest border border-white/30 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className="text-xs">📍</span> {activeTrip.destination}
                </span>
              </div>
              
              <h1 className="text-5xl lg:text-7xl font-black text-white tracking-tighter leading-none mb-6 drop-shadow-2xl max-w-4xl">
                {activeTrip.name}
              </h1>

              <div className={`flex flex-wrap gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className={`bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className="text-white/60 text-[10px] font-black uppercase tracking-widest">{isRTL ? 'תאריכים' : 'Dates'}</span>
                  <span className="text-white font-bold text-sm">
                    {new Date(activeTrip.startDate).toLocaleDateString(language === 'he' ? 'he-IL' : undefined, { month: 'short', day: 'numeric' })} - {new Date(activeTrip.endDate).toLocaleDateString(language === 'he' ? 'he-IL' : undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                </div>
                <div className={`bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className="text-white/60 text-[10px] font-black uppercase tracking-widest">{isRTL ? 'משך' : 'Duration'}</span>
                  <span className="text-white font-bold text-sm">{activeTrip.itinerary.length} {isRTL ? 'ימים' : 'Days'}</span>
                </div>
                <div className={`bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className="text-white/60 text-[10px] font-black uppercase tracking-widest">{isRTL ? 'מטיילים' : 'Travelers'}</span>
                  <span className="text-white font-bold text-sm capitalize">
                    {isRTL ? (
                      activeTrip.travelerType === 'solo' ? 'יחיד' :
                      activeTrip.travelerType === 'couple' ? 'זוג' :
                      activeTrip.travelerType === 'family' ? 'משפחה' :
                      activeTrip.travelerType === 'friends' ? 'חברים' :
                      activeTrip.travelerType === 'business' ? 'עסקים' : activeTrip.travelerType
                    ) : activeTrip.travelerType}
                  </span>
                </div>
                <div className={`bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <span className="text-white/60 text-[10px] font-black uppercase tracking-widest">{isRTL ? 'תקציב' : 'Budget'}</span>
                  <span className="text-white font-bold text-sm capitalize">
                    {isRTL ? (
                      activeTrip.budget === 'economy' ? 'חיסכון' :
                      activeTrip.budget === 'standard' ? 'סטנדרט' : 'יוקרה'
                    ) : activeTrip.budget}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* --- MAIN CONTENT SPLIT --- */}
        <div className={`flex flex-col ${isRTL ? 'lg:flex-row-reverse' : 'lg:flex-row'} min-h-[calc(100vh-45vh)]`}>
          
          {/* LEFT/RIGHT: ITINERARY LIST */}
          <div className={`w-full lg:w-7/12 bg-white ${isRTL ? 'border-l' : 'border-r'} border-slate-100`}>
            
            {/* TRIP PREFERENCES BAR */}
            <div className={`px-8 py-4 border-b border-slate-50 bg-slate-50/30 flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
               <div className={`flex items-center gap-3 text-slate-400 ${isRTL ? 'flex-row-reverse' : ''}`}>
                 <span className="text-lg">⚙️</span>
                 <span className="text-[10px] font-black uppercase tracking-widest">{isRTL ? 'העדפות טיול' : 'Trip Preferences'}</span>
               </div>
               <div className={`flex gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <button onClick={() => setIsExportModalOpen(true)} className="text-[10px] font-black uppercase tracking-widest text-amber-600 hover:text-amber-700">{isRTL ? 'ייצוא' : 'Export'}</button>
                  <button onClick={() => setIsCollabModalOpen(true)} className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600">{isRTL ? 'שיתוף' : 'Share'}</button>
               </div>
            </div>

            {/* DAY SELECTOR */}
            <div className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-100 px-8 py-4">
              <div className="flex items-center gap-4 overflow-x-auto hide-scrollbar">
                {activeTrip.itinerary.map((day) => (
                  <button
                    key={day.day}
                    onClick={() => setSelectedDay(day.day)}
                    className={`flex-shrink-0 px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest transition-all ${
                      selectedDay === day.day
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-100'
                      : 'bg-slate-50 text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {isRTL ? 'יום' : 'Day'} {day.day}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-8 lg:p-12">
              <div className="max-w-2xl mx-auto">
                
                {/* DAY ACTIONS */}
                <div className={`flex flex-wrap items-center gap-4 mb-12 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className="flex-1 min-w-[280px]">
                    <div className="relative group">
                      <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center pointer-events-none text-indigo-500`}>
                        🪄
                      </div>
                      <input 
                        type="text"
                        placeholder={isRTL ? 'בקש מה-AI לשנות את היום הזה...' : 'Ask AI to reshape this day...'}
                        className={`w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 ${isRTL ? 'pr-12 pl-16 text-right' : 'pl-12 pr-16 text-left'} text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:bg-white transition-all shadow-sm`}
                        value={dayEditInstruction[selectedDay - 1] || ''}
                        onChange={(e) => setDayEditInstruction({ ...dayEditInstruction, [selectedDay - 1]: e.target.value })}
                        onKeyDown={(e) => e.key === 'Enter' && handleMagicEdit(selectedDay - 1)}
                      />
                      <button 
                        disabled={isUpdatingDay[selectedDay - 1] || !dayEditInstruction[selectedDay - 1]}
                        onClick={() => handleMagicEdit(selectedDay - 1)}
                        className={`absolute ${isRTL ? 'left-2' : 'right-2'} top-2 bottom-2 bg-indigo-600 text-white px-4 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 transition-all disabled:opacity-30`}
                      >
                        {isUpdatingDay[selectedDay - 1] ? '...' : (isRTL ? 'החל' : 'Apply')}
                      </button>
                    </div>
                  </div>
                  <button 
                    onClick={() => setEditorState({ isOpen: true, dayIndex: selectedDay - 1, item: undefined })}
                    className={`bg-slate-900 text-white px-6 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-black transition-all shadow-lg active:scale-95 flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}
                  >
                    <span className="text-sm">+</span> {isRTL ? 'הוסף פעילות' : 'Add Activity'}
                  </button>
                </div>

                {isUpdatingDay[selectedDay - 1] && (
                  <div className="mb-12 bg-indigo-50 border border-indigo-100 rounded-3xl p-8 flex flex-col items-center justify-center text-center animate-pulse">
                    <div className="w-12 h-12 border-4 border-indigo-500/30 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
                    <h4 className="text-indigo-900 font-black text-lg mb-1 uppercase tracking-tighter">
                      {isRTL ? 'ה-AI מעצב מחדש את היום שלך' : 'AI is reshaping your day'}
                    </h4>
                    <p className="text-indigo-600/60 text-xs font-bold uppercase tracking-widest">
                      {isRTL ? 'ממטב מסלולים ופעילויות...' : 'Optimizing routes and activities...'}
                    </p>
                  </div>
                )}
                {timeOrder.map((tod) => {
                  const items = groupedItems[tod];
                  if (!items || items.length === 0) return null;

                  return (
                    <div key={tod} className="mb-12 last:mb-0">
                      <div className={`flex items-center gap-4 mb-8 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-2xl shadow-sm border border-amber-100">
                          {getTimeIcon(tod)}
                        </div>
                        <div className={isRTL ? 'text-right' : 'text-left'}>
                          <h3 className="text-xl font-black text-slate-800 leading-tight">{translatedTOD(tod)}</h3>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                            {language === 'he' ? (
                              tod === 'Morning' ? 'התחל את היום שלך' : tod === 'Afternoon' ? 'הרפתקאות אמצע היום' : 'רגיעה של ערב'
                            ) : (
                              tod === 'Morning' ? 'Start your day' : tod === 'Afternoon' ? 'Mid-day adventures' : 'Evening relaxation'
                            )}
                          </p>
                        </div>
                        <div className={`flex-1 h-px bg-slate-100 ${isRTL ? 'mr-4' : 'ml-4'}`} />
                      </div>

                      <div className={`space-y-6 relative ${isRTL ? 'pr-6' : 'pl-6'}`}>
                        {/* Timeline Line */}
                        <div className={`absolute ${isRTL ? 'right-0' : 'left-0'} top-0 bottom-0 w-px border-l-2 border-dashed border-slate-100`} />

                        {items.map((item, idx) => (
                          <div key={item.id} className="relative group">
                            {/* Marker */}
                            <div className={`absolute ${isRTL ? '-right-[1.65rem]' : '-left-[1.65rem]'} top-6 w-8 h-8 rounded-full bg-white border-2 border-slate-100 flex items-center justify-center text-[10px] font-black text-indigo-600 z-10 shadow-sm group-hover:border-indigo-400 transition-colors`}>
                              {idx + 1}
                            </div>

                            <div className={`bg-white rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-xl hover:scale-[1.01] transition-all overflow-hidden flex flex-col ${isRTL ? 'md:flex-row-reverse' : 'md:flex-row'} relative group ${isRTL ? 'text-right' : 'text-left'}`}>
                              {/* Item Actions */}
                              <div className={`absolute top-4 ${isRTL ? 'left-4' : 'right-4'} flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-20 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                <button 
                                  onClick={() => setEditorState({ isOpen: true, dayIndex: selectedDay - 1, item })}
                                  className="w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center text-slate-400 hover:text-indigo-600 transition-all border border-slate-50"
                                  title={isRTL ? "ערוך" : "Edit"}
                                >
                                  ✏️
                                </button>
                                <button 
                                  onClick={() => handleDeleteItem(selectedDay - 1, item.id)}
                                  className="w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center text-slate-400 hover:text-red-500 transition-all border border-slate-50"
                                  title={isRTL ? "מחק" : "Delete"}
                                >
                                  🗑️
                                </button>
                              </div>

                              <div className="flex-1 p-6">
                                <div className={`flex items-center justify-between mb-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                  <h4 className="text-xl font-black text-slate-800 tracking-tight">{item.title}</h4>
                                  <span className="text-[10px] font-black text-indigo-500 bg-indigo-50 px-2 py-1 rounded-lg uppercase tracking-widest">{item.time}</span>
                                </div>
                                
                                <div className="text-sm text-slate-500 font-medium leading-relaxed mb-4">
                                  {expandedItems[item.id] ? item.description : `${item.description.slice(0, 120)}${item.description.length > 120 ? '...' : ''}`}
                                  {item.description.length > 120 && (
                                    <button 
                                      onClick={() => toggleItemExpansion(item.id)}
                                      className={`${isRTL ? 'mr-2' : 'ml-2'} text-indigo-600 font-bold hover:underline`}
                                    >
                                      {expandedItems[item.id] ? (isRTL ? 'קרא פחות' : 'Read less') : (isRTL ? 'קרא עוד' : 'Read more')}
                                    </button>
                                  )}
                                </div>

                                <div className={`flex items-center gap-2 text-slate-400 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                  <span className="text-xs">📍</span>
                                  <span className="text-[10px] font-bold uppercase tracking-widest truncate">{item.location}</span>
                                </div>
                              </div>

                              <div className={`w-full md:w-48 h-48 md:h-auto overflow-hidden bg-slate-100 ${isRTL ? 'border-r' : 'border-l'} border-slate-50 relative group/img`}>
                                <PlaceImage 
                                  title={item.title}
                                  location={item.location}
                                  src={item.imageUrl}
                                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                                />
                                <button 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenItemImageSelector(selectedDay - 1, item.id, item.imageUrl || '', item.title);
                                  }}
                                  className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition-all flex items-center justify-center text-white text-[10px] font-black uppercase tracking-widest backdrop-blur-[2px] z-10"
                                >
                                  {isRTL ? 'שנה תמונה' : 'Change Image'}
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}

                {/* Discovery Hub Integration */}
                <div className="mt-20 pt-12 border-t border-slate-100">
                  <NearbySuggestions 
                    destination={activeTrip.destination} 
                    trip={activeTrip}
                    onAddItem={handleAddItemToTrip}
                    showAlert={showAlert}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT/LEFT: PERSISTENT MAP */}
          <div className="w-full lg:w-5/12 h-[60vh] lg:h-screen sticky top-0 bg-slate-100">
            <ItineraryMap trip={activeTrip} selectedDay={selectedDay} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`flex min-h-screen bg-[#fdfdfc] overflow-hidden ${isRTL ? 'flex-row-reverse' : ''}`}>
      <Sidebar activeView={activeView} setActiveView={setActiveView} user={user} onLogout={handleLogout} />
      
      <main className={`flex-1 overflow-y-auto h-screen scroll-smooth ${isRTL ? 'text-right' : 'text-left'}`}>
        {activeView === 'dashboard' && renderDashboard()}
        {activeView === 'trip-detail' && renderTripDetail()}
        {activeView === 'settings' && user && (
          <ProfileView user={user} onUpdateUser={handleUpdateUser} onLogout={handleLogout} />
        )}
      </main>

      <CreateTripModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSubmit={handleCreateTrip}
        isGenerating={isGenerating}
      />

      <ChatBot 
        activeTrip={activeTrip} 
        onUpdateItinerary={handleChatItineraryUpdate} 
      />

      <CustomDialog 
        isOpen={dialog.isOpen}
        type={dialog.type}
        title={dialog.title}
        message={dialog.message}
        onClose={closeDialog}
        onConfirm={dialog.onConfirm}
      />

      {activeTrip && (
        <ItemEditorModal 
          isOpen={editorState.isOpen}
          onClose={() => setEditorState({ ...editorState, isOpen: false })}
          onSave={handleSaveItem}
          trip={activeTrip}
          initialDayIndex={editorState.dayIndex}
          existingItem={editorState.item}
          onOpenImageSelector={handleOpenItemImageSelector}
        />
      )}

      <ImageSelectionModal 
        isOpen={imageModalState.isOpen}
        onClose={() => setImageModalState(prev => ({ ...prev, isOpen: false }))}
        onSave={handleSaveCoverImage}
        onGenerate={generateAIImage}
        tripName={imageModalState.tripName}
        destination={imageModalState.destination}
        currentUrl={imageModalState.currentUrl}
        trip={activeTrip || undefined}
      />

      {activeTrip && (
        <ExportTripModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          trip={activeTrip}
        />
      )}

      {activeTrip && (
        <EditTripModal 
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          trip={activeTrip}
          onUpdate={handleUpdateTrip}
        />
      )}

      {isCollabModalOpen && activeTrip && (
        <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in ${isRTL ? 'font-heebo' : 'font-sans'}`}>
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="p-8">
              <div className={`flex justify-between items-center mb-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <h3 className="text-2xl font-black text-slate-800">{isRTL ? 'שתף טיול' : 'Share Trip'}</h3>
                <button onClick={() => setIsCollabModalOpen(false)} className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition-all">×</button>
              </div>
              
              <form onSubmit={handleAddCollaborator} className={`mb-8 ${isRTL ? 'text-right' : 'text-left'}`}>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">{isRTL ? 'הזמן באמצעות אימייל' : 'Invite via Email'}</label>
                <div className={`flex gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <input 
                    type="email" 
                    required
                    dir="ltr"
                    value={newCollabEmail}
                    onChange={(e) => setNewCollabEmail(e.target.value)}
                    placeholder="friend@example.com"
                    className={`flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all ${isRTL ? 'text-right' : ''}`}
                  />
                  <button type="submit" className="bg-amber-500 text-white px-6 py-3 rounded-xl font-bold hover:bg-amber-600 transition-all shadow-md shadow-amber-500/20">
                    {isRTL ? 'הזמן' : 'Invite'}
                  </button>
                </div>
              </form>

              <div className={isRTL ? 'text-right' : 'text-left'}>
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">{isRTL ? 'שותפים נוכחיים' : 'Current Collaborators'}</h4>
                <div className="space-y-3 max-h-[200px] overflow-y-auto pr-2">
                  {activeTrip.collaborators.map((email, idx) => (
                    <div key={idx} className={`flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-8 h-8 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center font-bold text-xs uppercase">
                          {email.charAt(0)}
                        </div>
                        <span className="text-sm font-bold text-slate-700 truncate max-w-[180px]" title={email}>{email}</span>
                      </div>
                      {idx === 0 ? (
                        <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest bg-amber-50 px-2 py-1 rounded-md">{isRTL ? 'יוצר' : 'Creator'}</span>
                      ) : (
                        <button 
                          onClick={() => handleRemoveCollaborator(email)}
                          className="text-xs font-bold text-red-500 hover:text-red-600 p-1"
                        >
                          {isRTL ? 'הסר' : 'Remove'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
