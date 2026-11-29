export type TravelPace = 'relaxed' | 'moderate' | 'packed' | 'immersive' | 'spontaneous';
export type BudgetLevel = 'economy' | 'standard' | 'luxury';
export type TransportationPreference = 'rental_car' | 'public_transit' | 'taxi_rideshare' | 'walking_biking';

export interface LocationData {
  lat: number;
  lng: number;
  address?: string;
  name: string;
}

export interface ItineraryItem {
  id: string;
  time: string;
  title: string;
  description: string;
  location: string;
  coordinates?: { lat: number; lng: number }; // Added for map visualization
  category: 'activity' | 'accommodation' | 'transport' | 'dining' | 'market' | 'leisure';
  costEstimate?: number;
  isAiGenerated?: boolean;
  imageUrl?: string;
}

export interface ItineraryDay {
  day: number;
  date: string;
  items: ItineraryItem[];
  isOfflineAvailable?: boolean;
  offlineMetadata?: {
    rationale?: string;
    trafficNotes?: string;
    downloadedAt: string;
  };
}

export interface AIResponse {
  summary: string;
  startDate: string;
  endDate: string;
  itinerary: ItineraryDay[];
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  category: string;
  date: string;
  payerId: string;
}

export interface Trip {
  id: string;
  creatorId: string;
  creatorAvatar?: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  budget: BudgetLevel;
  pace: TravelPace;
  interests: string[];
  itinerary: ItineraryDay[];
  expenses: Expense[];
  collaborators: string[];
  documents: Array<{ id: string; name: string; url: string; type: string }>;
  customInstructions?: string; // Global travel preferences
  coverImageUrl?: string; // Custom cover image
  travelers?: number;
  travelerType?: string;
  transportationPreferences?: TransportationPreference[];
}

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  ageGroup?: string;
  interests: string[];
  travelStyle?: string;
  bio?: string;
  preferredLanguage?: 'en' | 'he';
}