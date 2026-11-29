
import { GoogleGenAI, Type, Chat, GenerateContentResponse, FunctionDeclaration, Modality } from "@google/genai";
import { Trip, AIResponse, ItineraryDay, ItineraryItem, Expense } from "./types";

// Use the official Gemini API key from environment
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface MapRecommendation {
  text: string;
  links: { title: string; uri: string }[];
  locations?: { title: string; lat: number; lng: number; uri: string; description?: string }[];
}

const updateItineraryDayTool: FunctionDeclaration = {
  name: 'updateItineraryDay',
  parameters: {
    type: Type.OBJECT,
    description: 'Update the activities and details for a specific day in the itinerary.',
    properties: {
      dayNumber: {
        type: Type.INTEGER,
        description: 'The day number to update (e.g., 1, 2, 3).',
      },
      newItems: {
        type: Type.ARRAY,
        description: 'The complete list of itinerary items for this day.',
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            time: { type: Type.STRING, description: 'Time of the activity (e.g. 09:00 AM)' },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            location: { type: Type.STRING },
            coordinates: {
              type: Type.OBJECT,
              properties: {
                lat: { type: Type.NUMBER },
                lng: { type: Type.NUMBER }
              },
              required: ["lat", "lng"]
            },
            category: { type: Type.STRING, enum: ['activity', 'accommodation', 'transport', 'dining', 'market', 'leisure'] },
            costEstimate: { type: Type.NUMBER }
          },
          required: ["id", "time", "title", "description", "location", "category", "coordinates"]
        }
      }
    },
    required: ['dayNumber', 'newItems'],
  },
};

// Helper to safely parse JSON from AI responses that might include markdown blocks or citations
const safeJsonParse = (text: string, fallback: any = {}) => {
  if (!text) return fallback;
  try {
    // 1. Try cleaning markdown code blocks if present
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
    if (jsonMatch && jsonMatch[1]) {
      return JSON.parse(jsonMatch[1].trim());
    }

    // 2. Try finding the first [ or { and last ] or }
    const startObj = text.indexOf('{');
    const startArr = text.indexOf('[');
    const startIdx = (startObj !== -1 && (startArr === -1 || startObj < startArr)) ? startObj : startArr;

    const endObj = text.lastIndexOf('}');
    const endArr = text.lastIndexOf(']');
    const endIdx = (endObj !== -1 && (endArr === -1 || endObj > endArr)) ? endObj : endArr;

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const potentialJson = text.substring(startIdx, endIdx + 1);
      return JSON.parse(potentialJson);
    }

    // 3. Fallback to simple replace for backward compatibility
    const cleanText = text.replace(/```json\n?|\n?```/g, "").trim();
    return JSON.parse(cleanText);
  } catch (e) {
    console.error("JSON Parse Error:", e);
    return fallback;
  }
};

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
  let dateContext = "";
  if (dates.isFlexible) {
    dateContext = `The traveler is flexible and wants to go in ${dates.month} for about ${dates.duration} days.`;
  } else {
    dateContext = `The trip is scheduled from ${dates.start} to ${dates.end}.`;
  }

  const transportContext = transportationPreferences && transportationPreferences.length > 0
    ? `\n  - Transportation Preferences: ${transportationPreferences.join(", ").replace(/_/g, ' ')}`
    : "";

  const prompt = `Generate a detailed travel itinerary for ${destination}${coordinates ? ` (Coordinates: ${coordinates.lat}, ${coordinates.lng})` : ""}.
  Preferences:
  - Budget: ${budget}
  - Pace: ${pace}
  - Interests: ${interests.join(", ")}${transportContext}
  - Dates: ${dateContext}
  - Travelers: ${travelers || 1} (${travelerType || 'solo'})
  - Language: ${language === 'he' ? 'HEBREW' : 'ENGLISH'}

  CRITICAL USER INSTRUCTIONS:
  ${customInstructions ? `The user has provided the following specific instructions. You MUST prioritize these instructions above all other preferences and ensure they are strictly followed in the generated itinerary:\n"${customInstructions}"` : "None"}

  MANDATORY LANGUAGE REQUIREMENT:
  You MUST generate ALL text (summary, titles, descriptions, location names) in ${language === 'he' ? 'HEBREW (עברית)' : 'ENGLISH'}.
  
  MANDATORY GEOLOCATION:
  For every single item in the itinerary, you MUST include precise "coordinates" (lat and lng). Use the Google Maps tool to find accurate geographic data for ${destination} and ensure every location has real coordinates. If coordinates were provided for the destination, use them as the primary anchor.
  
  OUTPUT FORMAT:
  You MUST return the itinerary as a JSON object in a markdown code block.
  The JSON structure MUST follow this schema:
  {
    "summary": "string",
    "startDate": "string",
    "endDate": "string",
    "itinerary": [
      {
        "day": number,
        "date": "string",
        "items": [
          {
            "id": "string",
            "time": "string",
            "title": "string",
            "description": "string",
            "location": "string",
            "coordinates": { "lat": number, "lng": number },
            "category": "string",
            "costEstimate": number
          }
        ]
      }
    ]
  }`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.1-pro-preview',
    contents: prompt,
    config: {
      tools: [{ googleMaps: {} }]
    }
  });

  const result = safeJsonParse(response.text || "{}");
  
  if (!result.itinerary || !Array.isArray(result.itinerary)) {
    throw new Error("Failed to generate a valid itinerary. The AI logic could not resolve the destination or preferences.");
  }

  return result;
};

export const analyzeExpenses = async (expenses: Expense[], budgetLevel: string): Promise<string> => {
  const prompt = `Analyze these travel expenses for a ${budgetLevel} trip: ${JSON.stringify(expenses)}. Identify spending trends and potential savings.`;
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: prompt
  });
  return response.text || "Analysis unavailable.";
};

export const modifyItineraryDay = async (
  day: ItineraryDay,
  instruction: string,
  destination: string,
  customInstructions?: string,
  language: 'en' | 'he' = 'en'
): Promise<ItineraryDay> => {
  // Simplify the input object to focus on the content, reducing potential confusion for the model
  const dayContext = {
    dayNumber: day.day,
    date: day.date,
    currentItems: day.items.map(({ time, title, description, location, category }) => ({ time, title, description, location, category }))
  };

  const prompt = `Act as an expert travel planner for ${destination}.
  
  User Request: "${instruction}"
  ${customInstructions ? `\nCRITICAL OVERALL TRIP PREFERENCES (MUST PRIORITIZE):\n"${customInstructions}"` : ''}

  Context (Current Schedule for Day ${day.day}):
  ${JSON.stringify(dayContext)}

  Task:
  - Completely rewrite the items for Day ${day.day} to satisfy the user request.
  - You can add, remove, or reorder items.
  - Keep the timeline logical.
  - LANGUAGE: Generate all text in ${language === 'he' ? 'HEBREW (עברית)' : 'ENGLISH'}.
  - MANDATORY GEOLOCATION: Provide valid coordinates (lat/lng) for every item. Use the Google Maps tool to find accurate geographic data.
  - Return the FULL day object structure as a JSON object in a markdown code block.
  
  JSON Structure:
  {
    "day": number,
    "date": "string",
    "items": [
      {
        "id": "string",
        "time": "string",
        "title": "string",
        "description": "string",
        "location": "string",
        "coordinates": { "lat": number, "lng": number },
        "category": "string",
        "costEstimate": number
      }
    ]
  }
  `;

  const response = await ai.models.generateContent({
    model: 'gemini-3.1-pro-preview',
    contents: prompt,
    config: {
      tools: [{ googleMaps: {} }]
    }
  });

  const result = safeJsonParse(response.text || "{}");
  
  // Post-processing: Ensure IDs exist if the model missed them (though schema requests them)
  if (result && result.items) {
    result.items = result.items.map((item: any) => ({
      ...item,
      id: item.id || Math.random().toString(36).substr(2, 9)
    }));
  }

  return result;
};

export const analyzeDocument = async (base64: string, mimeType: string): Promise<string> => {
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: {
      parts: [
        { inlineData: { data: base64, mimeType } },
        { text: "Analyze this travel document. Provide a concise summary of the key details." }
      ]
    }
  });
  return response.text || "No details extracted.";
};

export const getLocalRecommendations = async (
  destination: string,
  type: string,
  coords?: { latitude: number; longitude: number }
): Promise<MapRecommendation> => {
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: `List 5 recommended ${type} in ${destination}. 
    Provide a brief overview of why these spots are notable.
    Then, output a JSON block containing the locations you found.
    The JSON should be an array of objects, each with:
    - title: string
    - lat: number (latitude)
    - lng: number (longitude)
    - description: string (1-sentence description)
    
    Ensure you use the googleMaps tool to find accurate coordinates.
    Format your response as:
    Overview text here...
    \`\`\`json
    [
      { "title": "Place 1", "lat": 12.34, "lng": 56.78, "description": "..." }
    ]
    \`\`\`
    `,
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: coords ? { latitude: coords.latitude, longitude: coords.longitude } : undefined
        }
      }
    }
  });

  const text = response.text || "";
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const links = chunks
    .filter(chunk => chunk.maps)
    .map(chunk => ({ title: chunk.maps!.title || 'Location', uri: chunk.maps!.uri })) || [];

  let locations: any[] = [];
  try {
    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch && jsonMatch[1]) {
      locations = JSON.parse(jsonMatch[1]);
    } else {
      const startIdx = text.indexOf('[');
      const endIdx = text.lastIndexOf(']');
      if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        locations = JSON.parse(text.substring(startIdx, endIdx + 1));
      }
    }
  } catch (e) {
    console.error("Failed to parse locations JSON", e);
  }

  // Add uri to locations
  locations = locations.map(loc => ({
    ...loc,
    uri: `https://www.google.com/maps/search/${encodeURIComponent(loc.title + " " + destination)}`
  }));

  // Ensure unique results if model repeated
  const uniqueLocations = Array.from(new Map(locations.map(item => [item.title, item])).values());

  return { text, links, locations: uniqueLocations };
};

export const searchDestinationInfo = async (destination: string, query: string): Promise<MapRecommendation> => {
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: `Find ${query} in ${destination}. Highlight 5 distinct results.
    Provide a brief overview of why these spots are notable.
    Then, output a JSON block containing the locations you found.
    The JSON should be an array of objects, each with:
    - title: string
    - lat: number (latitude)
    - lng: number (longitude)
    - description: string (Context)
    
    Ensure you use the googleMaps tool to find accurate coordinates.
    Format your response as:
    Overview text here...
    \`\`\`json
    [
      { "title": "Place 1", "lat": 12.34, "lng": 56.78, "description": "..." }
    ]
    \`\`\`
    `,
    config: { 
      tools: [{ googleMaps: {} }, { googleSearch: {} }],
      toolConfig: { includeServerSideToolInvocations: true }
    }
  });

  const text = response.text || "";
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const links = chunks
    .filter(chunk => chunk.web)
    .map(chunk => ({ title: chunk.web!.title || 'Source', uri: chunk.web!.uri })) || [];

  let locations: any[] = [];
  try {
    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch && jsonMatch[1]) {
      locations = JSON.parse(jsonMatch[1]);
    } else {
      const startIdx = text.indexOf('[');
      const endIdx = text.lastIndexOf(']');
      if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        locations = JSON.parse(text.substring(startIdx, endIdx + 1));
      }
    }
  } catch (e) {
    console.error("Failed to parse locations JSON", e);
  }

  // Add uri to locations
  locations = locations.map(loc => ({
    ...loc,
    uri: `https://www.google.com/maps/search/${encodeURIComponent(loc.title + " " + destination)}`
  }));

  return { text, links, locations };
};

export const createTripChat = (language: 'en' | 'he' = 'en', trip?: Trip): Chat => {
  const systemInstruction = `You are Wanderlust AI concierge. ${trip ? `Trip to ${trip.destination}.` : ""} 
  Language: ${language === 'he' ? 'HEBREW (עברית)' : 'ENGLISH'}. 
  You MUST respond to the user in ${language === 'he' ? 'HEBREW' : 'ENGLISH'}.
  Use updateItineraryDay tool for changes. 
  Always include coordinates for any location you mention or add.
  Use the googleMaps tool to find accurate real-time data for locations, traffic, and points of interest.`;
  return ai.chats.create({
    model: 'gemini-flash-latest',
    config: {
      systemInstruction,
      tools: [{ functionDeclarations: [updateItineraryDayTool] }, { googleMaps: {} }],
      toolConfig: { includeServerSideToolInvocations: true }
    }
  });
};

export const generateSpeech = async (text: string): Promise<string> => {
  const response = await ai.models.generateContent({
    model: "gemini-flash-latest",
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    },
  });
  return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || "";
};

export const getTrafficAwareRoutes = async (destination: string, items: ItineraryItem[]): Promise<MapRecommendation> => {
  const stops = items.map(i => i.location).join(", ");
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: `Analyze traffic in ${destination} between: ${stops}.`,
    config: { tools: [{ googleMaps: {} }] }
  });
  const links = response.candidates?.[0]?.groundingMetadata?.groundingChunks
    ?.filter(chunk => chunk.maps)
    ?.map(chunk => ({ title: chunk.maps!.title || 'Route', uri: chunk.maps!.uri })) || [];
  return { text: response.text || "Traffic info unavailable.", links };
};

export const optimizeDayOrder = async (day: ItineraryDay, destination: string): Promise<{ items: ItineraryItem[], rationale: string, links: { title: string, uri: string }[] }> => {
  const groundingResponse = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: `Suggest the most efficient route for the following locations in ${destination}: ${day.items.map(i => i.location).join(", ")}. Consider minimizing travel time, logical flow, and potential traffic.`,
    config: { tools: [{ googleMaps: {} }] }
  });
  const links = groundingResponse.candidates?.[0]?.groundingMetadata?.groundingChunks
    ?.filter(chunk => chunk.maps)
    ?.map(chunk => ({ title: chunk.maps!.title || 'Waypoint', uri: chunk.maps!.uri })) || [];

  const reorderResponse = await ai.models.generateContent({
    model: 'gemini-3.1-pro-preview',
    contents: `Re-order these itinerary items to minimize travel time and ensure a logical flow, considering potential traffic. Use the following efficiency analysis as a guide: "${groundingResponse.text}". 
    
    IMPORTANT: You must adjust the 'time' field of each item to reflect a realistic schedule based on the new order and estimated travel times. Ensure the times are sequential.
    
    RETURN JSON ARRAY OF ITEMS ONLY. Items: ${JSON.stringify(day.items)}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            time: { type: Type.STRING },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            location: { type: Type.STRING },
            coordinates: {
              type: Type.OBJECT,
              properties: { lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } },
              required: ["lat", "lng"]
            },
            category: { type: Type.STRING },
            costEstimate: { type: Type.NUMBER }
          },
          required: ["id", "time", "title", "description", "location", "category", "coordinates"]
        }
      }
    }
  });

  return { items: safeJsonParse(reorderResponse.text || "[]", []), rationale: groundingResponse.text || "Optimized.", links };
};

export const generatePlaceImage = async (title: string, location: string): Promise<string | null> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-image-preview',
      contents: {
        parts: [
          { text: `A highly realistic, professional travel photography shot of ${title} in ${location}. 
          The image should capture the specific architectural style, natural landscape, and local atmosphere. 
          No text, logos, or watermarks.` }
        ]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9",
          imageSize: "1K"
        }
      }
    });
    
    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
      }
    }
    return null;
  } catch (e) {
    if (e instanceof Error && e.message.includes("403")) {
      console.warn("Place image generation forbidden (403). Use a personal API key.");
    }
    console.error("Failed to generate place image", e);
    // Fallback to gemini-2.5-flash-image
    try {
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-flash-image', // gemini-flash-image is the stable alias for general tasks
        contents: {
          parts: [
            { text: `A highly realistic, professional travel photography shot of ${title} in ${location}. 
            The image should capture the specific architectural style, natural landscape, and local atmosphere. 
            No text, logos, or watermarks.` }
          ]
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9"
          }
        }
      });
      const fallbackParts = fallbackResponse.candidates?.[0]?.content?.parts || [];
      for (const part of fallbackParts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
        }
      }
    } catch (fallbackError) {
      if (fallbackError instanceof Error && fallbackError.message.includes("403")) {
        console.warn("Place image fallback forbidden (403).");
      }
      console.error("Place image generation fallback failed", fallbackError);
    }
    return null;
  }
};

export const searchMapPOIs = async (destination: string, query: string): Promise<MapRecommendation> => {
    const response = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: `Find interesting places matching "${query}" in or near ${destination}.
      Provide a brief overview of why these spots are notable.
      Then, output a JSON block containing the locations you found.
      The JSON should be an array of objects, each with:
      - title: string
      - lat: number (latitude)
      - lng: number (longitude)
      - description: string
      
      Ensure you use the googleMaps tool to find accurate coordinates.
      Format your response as:
      Overview text here...
      \`\`\`json
      [
        { "title": "Place 1", "lat": 12.34, "lng": 56.78, "description": "..." }
      ]
      \`\`\`
      `,
      config: {
        tools: [{ googleMaps: {} }]
      }
    });

  const text = response.text || "";
  let locations: any[] = [];
  
  try {
    const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch && jsonMatch[1]) {
      locations = JSON.parse(jsonMatch[1]);
    } else {
      // Fallback if no markdown block
      const startIdx = text.indexOf('[');
      const endIdx = text.lastIndexOf(']');
      if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        locations = JSON.parse(text.substring(startIdx, endIdx + 1));
      }
    }
  } catch (e) {
    console.error("Failed to parse locations JSON", e);
  }

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const mapChunks = chunks.filter(chunk => chunk.maps);
  
  locations = locations.map(loc => {
    const matchedChunk = mapChunks.find(c => 
      c.maps!.title?.toLowerCase().includes(loc.title.toLowerCase()) || 
      loc.title.toLowerCase().includes(c.maps!.title?.toLowerCase() || '')
    );
    return {
      ...loc,
      uri: matchedChunk?.maps!.uri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc.title + ' ' + destination)}`
    };
  });

  return {
    text: text.replace(/```json\n[\s\S]*?\n```/, '').trim(),
    links: locations.map(l => ({ title: l.title, uri: l.uri })),
    locations
  };
};

export const getLocationSuggestions = async (query: string, context?: string): Promise<any[]> => {
  if (!query || query.length < 2) return [];
  
  const prompt = `Find exactly 5 location suggestions for the search query: "${query}" ${context ? `in the context of ${context}` : ''}.
  
  MANDATORY: 
  - If the query is in Hebrew, search for the location globally but return the title and location in Hebrew.
  - Use the googleMaps tool to find accurate real locations with coordinates.
  - Return ONLY a JSON array of objects.
  
  JSON Schema:
  {
    "type": "array",
    "items": {
      "type": "object",
      "properties": {
        "title": { "type": "string", "description": "The name of the place (e.g. Paris)" },
        "location": { "type": "string", "description": "Short address or city/country (e.g. France)" },
        "lat": { "type": "number" },
        "lng": { "type": "number" }
      },
      "required": ["title", "location", "lat", "lng"]
    }
  }`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-pro-preview',
      contents: prompt,
      config: {
        tools: [{ googleMaps: {} }],
        toolConfig: { includeServerSideToolInvocations: true }
      }
    });

    return safeJsonParse(response.text || "[]", []);
  } catch (e) {
    console.error("Autocomplete failed", e);
    return [];
  }
};

export const findRealImageURL = async (query: string): Promise<string | null> => {
  try {
    // Use gemini-flash-latest for search-based grounding
    const response = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: `Search for a direct high-resolution image URL for ${query}. 
      CRITICAL: You MUST ONLY return a REAL URL that you found in the search results chunks. 
      DO NOT GUESS filenames or patterns (e.g., don't just guess a wiki page name).
      If no direct image URL is found in the search chunks, return "null".`,
      config: {
        tools: [{ googleSearch: {} }]
      }
    });

    // 1. Try to extract from grounding metadata (Safest results)
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      if (chunk.web && (chunk.web.uri.endsWith('.jpg') || chunk.web.uri.endsWith('.png') || chunk.web.uri.includes('unsplash.com/photo'))) {
        return chunk.web.uri;
      }
    }

    // 2. Fallback to model's text if it looks like a valid URL
    const url = response.text?.trim() || "";
    if (url.startsWith("http") && (url.includes('.jpg') || url.includes('.png') || url.includes('images.unsplash.com'))) {
      return url;
    }
    
    return null;
  } catch (e) {
    console.error("Failed to find real image URL", e);
    return null;
  }
};

export const searchRealImages = async (query: string): Promise<string[]> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: `Find multiple distinct high-quality image URLs for: "${query}". Use Google Search to find real sources like Wikimedia and Unsplash.`,
      config: {
        tools: [{ googleSearch: {} }]
      }
    });

    const results: string[] = [];
    
    // 1. Extract from grounding metadata
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      if (chunk.web && (chunk.web.uri.includes('.jpg') || chunk.web.uri.includes('.png') || chunk.web.uri.includes('photo-'))) {
        results.push(chunk.web.uri);
      }
    }

    // 2. Parse from text if needed
    const text = response.text || "";
    const urlMatches = text.match(/https?:\/\/[^\s"']+(?:\.jpg|\.png|photo-[^\s"']+)/gi);
    if (urlMatches) {
      results.push(...urlMatches);
    }

    return [...new Set(results)].slice(0, 10);
  } catch (e) {
    console.error("Failed to search real images", e);
    return [];
  }
};

export const generateAIImage = async (prompt: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-image-preview',
      contents: {
        parts: [{ text: prompt }]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9",
          imageSize: "1K"
        }
      }
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
      }
    }
    return "";
  } catch (error) {
    if (error instanceof Error && error.message.includes("403")) {
      console.warn("AI Image generation forbidden (403). The current API key may not have access to image generation models. Please select a personal API key in settings.");
    }
    console.error("AI Image generation failed", error);
    // Fallback to gemini-2.5-flash-image if 3.1 fails or requires different billing
    try {
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-flash-image',
        contents: {
          parts: [{ text: prompt }]
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9"
          }
        }
      });
      const fallbackParts = fallbackResponse.candidates?.[0]?.content?.parts || [];
      for (const part of fallbackParts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
        }
      }
    } catch (fallbackError) {
      if (fallbackError instanceof Error && fallbackError.message.includes("403")) {
        console.warn("Fallback image generation also forbidden (403).");
      }
      console.error("Image generation fallback failed", fallbackError);
    }
    return "";
  }
};

export const generateTripCoverImage = async (prompt: string): Promise<string> => {
  // Try to find a real image first if the prompt looks like a location
  try {
    const realImg = await findRealImageURL(prompt);
    if (realImg) return realImg;
  } catch (e) {
    console.error("Failed to find real cover image", e);
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-image-preview',
      contents: {
        parts: [{ text: `A cinematic, high-end travel photography cover image for: ${prompt}. Capturing iconic landscapes and colors. No text.` }]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9",
          imageSize: "1K"
        }
      }
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
      }
    }
    return "";
  } catch (error) {
    if (error instanceof Error && error.message.includes("403")) {
      console.warn("Cover image generation forbidden (403).");
    }
    console.error("Image generation failed", error);
    // Fallback
    try {
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-flash-image',
        contents: {
          parts: [{ text: `A cinematic, high-end travel photography cover image for: ${prompt}. Capturing iconic landscapes and colors. No text.` }]
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9"
          }
        }
      });
      const fallbackParts = fallbackResponse.candidates?.[0]?.content?.parts || [];
      for (const part of fallbackParts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
        }
      }
    } catch (fe) {
      if (fe instanceof Error && fe.message.includes("403")) {
        console.warn("Cover image fallback forbidden (403).");
      }
      console.error("Image generation fallback failed", fe);
    }
    return "";
  }
};
