import type { Chat, GenerateContentResponse } from "@google/genai";
import { auth } from "./firebase";
import { Trip, AIResponse, ItineraryDay, ItineraryItem, Expense } from "./types";

export interface MapRecommendation {
  text: string;
  links: { title: string; uri: string }[];
  locations?: { title: string; lat: number; lng: number; uri: string; description?: string }[];
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("You must be signed in to use AI features.");
  }
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

async function postAiJson<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(`/api/ai/${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = `AI request failed (${response.status})`;
    try {
      const errData = await response.json();
      if (errData && typeof errData.error === "string") {
        message = errData.error;
      }
    } catch {
      // Ignore JSON parse errors on error responses
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export const generateTripItinerary = async (
  destination: string,
  budget: string,
  pace: string,
  interests: string[],
  dates: {
    start?: string;
    end?: string;
    isFlexible: boolean;
    month?: string;
    duration?: number;
  },
  customInstructions?: string,
  travelers?: number,
  travelerType?: string,
  transportationPreferences?: string[],
  language: 'en' | 'he' = 'en',
  coordinates?: { lat: number; lng: number }
): Promise<AIResponse> => {
  return postAiJson<AIResponse>("generate-itinerary", {
    destination,
    budget,
    pace,
    interests,
    dates,
    customInstructions,
    travelers,
    travelerType,
    transportationPreferences,
    language,
    coordinates,
  });
};

export const analyzeExpenses = async (expenses: Expense[], budgetLevel: string): Promise<string> => {
  const data = await postAiJson<{ text: string }>("analyze-expenses", {
    expenses,
    budgetLevel,
  });
  return data.text || "Analysis unavailable.";
};

export const modifyItineraryDay = async (
  day: ItineraryDay,
  instruction: string,
  destination: string,
  customInstructions?: string,
  language: 'en' | 'he' = 'en'
): Promise<ItineraryDay> => {
  return postAiJson<ItineraryDay>("modify-itinerary-day", {
    day,
    instruction,
    destination,
    customInstructions,
    language,
  });
};

export const analyzeDocument = async (base64: string, mimeType: string): Promise<string> => {
  const data = await postAiJson<{ text: string }>("analyze-document", {
    base64,
    mimeType,
  });
  return data.text || "No details extracted.";
};

export const getLocalRecommendations = async (
  destination: string,
  type: string,
  coords?: { latitude: number; longitude: number }
): Promise<MapRecommendation> => {
  return postAiJson<MapRecommendation>("local-recommendations", {
    destination,
    type,
    coords,
  });
};

export const searchDestinationInfo = async (destination: string, query: string): Promise<MapRecommendation> => {
  return postAiJson<MapRecommendation>("search-destination-info", {
    destination,
    query,
  });
};

export const createTripChat = (language: 'en' | 'he' = 'en', trip?: Trip): Chat => {
  const sessionId = createSessionId();
  const destination = trip?.destination;

  const clientChat = {
    async sendMessageStream(params: { message: unknown }) {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/ai/chat/stream", {
        method: "POST",
        headers,
        body: JSON.stringify({
          sessionId,
          language,
          destination,
          message: params.message,
        }),
      });

      if (!response.ok || !response.body) {
        let message = `Chat request failed (${response.status})`;
        try {
          const errData = await response.json();
          if (errData && typeof errData.error === "string") {
            message = errData.error;
          }
        } catch {
          // Ignore JSON parse errors
        }
        throw new Error(message);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      async function* streamGenerator(): AsyncGenerator<GenerateContentResponse, void, unknown> {
        let buffer = "";
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              yield JSON.parse(trimmed) as GenerateContentResponse;
            }
          }
          const trailing = (buffer + decoder.decode()).trim();
          if (trailing) {
            yield JSON.parse(trailing) as GenerateContentResponse;
          }
        } finally {
          reader.releaseLock();
        }
      }

      return streamGenerator();
    },

    async sendMessage(params: { message: unknown }): Promise<GenerateContentResponse> {
      const data = await postAiJson<{ text: string; functionCalls?: unknown[] }>("chat/message", {
        sessionId,
        language,
        destination,
        message: params.message,
      });
      return data as unknown as GenerateContentResponse;
    },
  };

  return clientChat as unknown as Chat;
};

export const generateSpeech = async (text: string): Promise<string> => {
  const data = await postAiJson<{ audio: string }>("generate-speech", { text });
  return data.audio || "";
};

export const getTrafficAwareRoutes = async (destination: string, items: ItineraryItem[]): Promise<MapRecommendation> => {
  return postAiJson<MapRecommendation>("traffic-routes", {
    destination,
    items,
  });
};

export const optimizeDayOrder = async (
  day: ItineraryDay,
  destination: string
): Promise<{ items: ItineraryItem[]; rationale: string; links: { title: string; uri: string }[] }> => {
  return postAiJson<{ items: ItineraryItem[]; rationale: string; links: { title: string; uri: string }[] }>(
    "optimize-day-order",
    { day, destination }
  );
};

export const generatePlaceImage = async (title: string, location: string): Promise<string | null> => {
  try {
    const data = await postAiJson<{ imageUrl: string | null }>("generate-place-image", {
      title,
      location,
    });
    return data.imageUrl ?? null;
  } catch (e) {
    console.error("Failed to generate place image", e);
    return null;
  }
};

export const searchMapPOIs = async (destination: string, query: string): Promise<MapRecommendation> => {
  return postAiJson<MapRecommendation>("search-map-pois", {
    destination,
    query,
  });
};

export const getLocationSuggestions = async (query: string, context?: string): Promise<any[]> => {
  if (!query || query.length < 2) return [];
  try {
    const data = await postAiJson<{ suggestions: any[] }>("location-suggestions", {
      query,
      context,
    });
    return Array.isArray(data.suggestions) ? data.suggestions : [];
  } catch (e) {
    console.error("Autocomplete failed", e);
    return [];
  }
};

export const findRealImageURL = async (query: string): Promise<string | null> => {
  try {
    const data = await postAiJson<{ imageUrl: string | null }>("find-real-image", {
      query,
    });
    return data.imageUrl ?? null;
  } catch (e) {
    console.error("Failed to find real image URL", e);
    return null;
  }
};

export const searchRealImages = async (query: string): Promise<string[]> => {
  try {
    const data = await postAiJson<{ images: string[] }>("search-real-images", {
      query,
    });
    return Array.isArray(data.images) ? data.images : [];
  } catch (e) {
    console.error("Failed to search real images", e);
    return [];
  }
};

export const generateAIImage = async (prompt: string): Promise<string> => {
  try {
    const data = await postAiJson<{ imageUrl: string }>("generate-image", {
      prompt,
    });
    return data.imageUrl || "";
  } catch (error) {
    console.error("AI Image generation failed", error);
    return "";
  }
};

export const generateTripCoverImage = async (prompt: string): Promise<string> => {
  try {
    const data = await postAiJson<{ imageUrl: string }>("generate-cover-image", {
      prompt,
    });
    return data.imageUrl || "";
  } catch (error) {
    console.error("Cover image generation failed", error);
    return "";
  }
};
