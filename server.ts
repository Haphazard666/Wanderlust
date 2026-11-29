import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import {
  GoogleGenAI,
  Type,
  Modality,
  FunctionDeclaration,
  Chat,
} from "@google/genai";
import type { ItineraryDay, ItineraryItem, Expense } from "./types";

interface AuthedRequest extends Request {
  uid?: string;
}

function getFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  if (process.env.GOOGLE_CLOUD_PROJECT) return process.env.GOOGLE_CLOUD_PROJECT;
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (typeof parsed.projectId === "string" && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch (err) {
    console.error("Failed to read firebase-applet-config.json:", err);
  }
  return undefined;
}

if (getApps().length === 0) {
  const projectId = getFirebaseProjectId();
  initializeApp(projectId ? { projectId } : undefined);
}

let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// Per-user in-memory rate limiter for /api/ai/* (30 requests per minute per uid)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimitBuckets = new Map<string, number[]>();

const rateLimitCleanup = setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW_MS;
  for (const [uid, timestamps] of rateLimitBuckets.entries()) {
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length === 0) {
      rateLimitBuckets.delete(uid);
    } else {
      rateLimitBuckets.set(uid, recent);
    }
  }
}, 5 * 60_000);
rateLimitCleanup.unref();

// In-memory chat sessions scoped by Firebase UID
const CHAT_SESSION_TTL_MS = 30 * 60_000;
const MAX_CHAT_SESSIONS = 500;
const chatSessions = new Map<
  string,
  { uid: string; chat: Chat; updatedAt: number }
>();

const chatCleanup = setInterval(() => {
  const cutoff = Date.now() - CHAT_SESSION_TTL_MS;
  for (const [sessionId, entry] of chatSessions.entries()) {
    if (entry.updatedAt < cutoff) {
      chatSessions.delete(sessionId);
    }
  }
}, 5 * 60_000);
chatCleanup.unref();

const updateItineraryDayTool: FunctionDeclaration = {
  name: "updateItineraryDay",
  parameters: {
    type: Type.OBJECT,
    description:
      "Update the activities and details for a specific day in the itinerary.",
    properties: {
      dayNumber: {
        type: Type.INTEGER,
        description: "The day number to update (e.g., 1, 2, 3).",
      },
      newItems: {
        type: Type.ARRAY,
        description: "The complete list of itinerary items for this day.",
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            time: {
              type: Type.STRING,
              description: "Time of the activity (e.g. 09:00 AM)",
            },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            location: { type: Type.STRING },
            coordinates: {
              type: Type.OBJECT,
              properties: {
                lat: { type: Type.NUMBER },
                lng: { type: Type.NUMBER },
              },
              required: ["lat", "lng"],
            },
            category: {
              type: Type.STRING,
              enum: [
                "activity",
                "accommodation",
                "transport",
                "dining",
                "market",
                "leisure",
              ],
            },
            costEstimate: { type: Type.NUMBER },
          },
          required: [
            "id",
            "time",
            "title",
            "description",
            "location",
            "category",
            "coordinates",
          ],
        },
      },
    },
    required: ["dayNumber", "newItems"],
  },
};

const safeJsonParse = (text: string, fallback: any = {}) => {
  if (!text) return fallback;
  try {
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
    if (jsonMatch && jsonMatch[1]) {
      return JSON.parse(jsonMatch[1].trim());
    }

    const startObj = text.indexOf("{");
    const startArr = text.indexOf("[");
    const startIdx =
      startObj !== -1 && (startArr === -1 || startObj < startArr)
        ? startObj
        : startArr;

    const endObj = text.lastIndexOf("}");
    const endArr = text.lastIndexOf("]");
    const endIdx =
      endObj !== -1 && (endArr === -1 || endObj > endArr) ? endObj : endArr;

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const potentialJson = text.substring(startIdx, endIdx + 1);
      return JSON.parse(potentialJson);
    }

    const cleanText = text.replace(/```json\n?|\n?```/g, "").trim();
    return JSON.parse(cleanText);
  } catch (e) {
    console.error("JSON Parse Error:", e);
    return fallback;
  }
};

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization token." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Missing or invalid authorization token." });
    return;
  }

  try {
    const decoded = await getAuth().verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authorization token." });
  }
}

function perUserRateLimit(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const uid = req.uid;
  if (!uid) {
    res.status(401).json({ error: "Unauthorized." });
    return;
  }

  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = rateLimitBuckets.get(uid) || [];
  const recent = existing.filter((t) => t > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    res.setHeader("Retry-After", String(retryAfterSec));
    res.status(429).json({
      error: "Rate limit exceeded. Please wait before making more AI requests.",
    });
    return;
  }

  recent.push(now);
  rateLimitBuckets.set(uid, recent);
  next();
}

function getOrCreateChatSession(
  uid: string,
  sessionId: string,
  language: "en" | "he",
  destination?: string
): Chat | null {
  const existing = chatSessions.get(sessionId);
  if (existing) {
    if (existing.uid !== uid) {
      return null;
    }
    existing.updatedAt = Date.now();
    return existing.chat;
  }

  if (chatSessions.size >= MAX_CHAT_SESSIONS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of chatSessions.entries()) {
      if (v.updatedAt < oldestTime) {
        oldestTime = v.updatedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      chatSessions.delete(oldestKey);
    }
  }

  const ai = getAiClient();
  const systemInstruction = `You are Wanderlust AI concierge. ${destination ? `Trip to ${destination}.` : ""} 
  Language: ${language === "he" ? "HEBREW (עברית)" : "ENGLISH"}. 
  You MUST respond to the user in ${language === "he" ? "HEBREW" : "ENGLISH"}.
  Use updateItineraryDay tool for changes. 
  Always include coordinates for any location you mention or add.
  Use the googleMaps tool to find accurate real-time data for locations, traffic, and points of interest.`;

  const chat = ai.chats.create({
    model: "gemini-flash-latest",
    config: {
      systemInstruction,
      tools: [
        { functionDeclarations: [updateItineraryDayTool] },
        { googleMaps: {} },
      ],
      toolConfig: { includeServerSideToolInvocations: true },
    },
  });

  chatSessions.set(sessionId, { uid, chat, updatedAt: Date.now() });
  return chat;
}

async function findRealImageUrlInternal(query: string): Promise<string | null> {
  try {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: `Search for a direct high-resolution image URL for ${query}. 
      CRITICAL: You MUST ONLY return a REAL URL that you found in the search results chunks. 
      DO NOT GUESS filenames or patterns (e.g., don't just guess a wiki page name).
      If no direct image URL is found in the search chunks, return "null".`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      if (
        chunk.web &&
        (chunk.web.uri.endsWith(".jpg") ||
          chunk.web.uri.endsWith(".png") ||
          chunk.web.uri.includes("unsplash.com/photo"))
      ) {
        return chunk.web.uri;
      }
    }

    const url = response.text?.trim() || "";
    if (
      url.startsWith("http") &&
      (url.includes(".jpg") ||
        url.includes(".png") ||
        url.includes("images.unsplash.com"))
    ) {
      return url;
    }

    return null;
  } catch (e) {
    console.error("Failed to find real image URL", e);
    return null;
  }
}

function createAiRouter() {
  const router = express.Router();

  router.use(express.json({ limit: "1mb" }));
  router.use(requireFirebaseAuth);
  router.use(perUserRateLimit);

  router.post("/generate-itinerary", async (req: AuthedRequest, res: Response) => {
    try {
      const {
        destination,
        budget,
        pace,
        interests,
        dates,
        customInstructions,
        travelers,
        travelerType,
        transportationPreferences,
        language = "en",
        coordinates,
      } = req.body || {};

      if (typeof destination !== "string" || !destination.trim() || !dates || typeof dates !== "object") {
        res.status(400).json({ error: "Invalid itinerary request." });
        return;
      }

      const safeInterests = Array.isArray(interests) ? interests : [];
      const safeTransport = Array.isArray(transportationPreferences)
        ? transportationPreferences
        : [];

      let dateContext = "";
      if (dates.isFlexible) {
        dateContext = `The traveler is flexible and wants to go in ${dates.month} for about ${dates.duration} days.`;
      } else {
        dateContext = `The trip is scheduled from ${dates.start} to ${dates.end}.`;
      }

      const transportContext =
        safeTransport.length > 0
          ? `\n  - Transportation Preferences: ${safeTransport.join(", ").replace(/_/g, " ")}`
          : "";

      const prompt = `Generate a detailed travel itinerary for ${destination}${coordinates ? ` (Coordinates: ${coordinates.lat}, ${coordinates.lng})` : ""}.
  Preferences:
  - Budget: ${budget}
  - Pace: ${pace}
  - Interests: ${safeInterests.join(", ")}${transportContext}
  - Dates: ${dateContext}
  - Travelers: ${travelers || 1} (${travelerType || "solo"})
  - Language: ${language === "he" ? "HEBREW" : "ENGLISH"}

  CRITICAL USER INSTRUCTIONS:
  ${customInstructions ? `The user has provided the following specific instructions. You MUST prioritize these instructions above all other preferences and ensure they are strictly followed in the generated itinerary:\n"${customInstructions}"` : "None"}

  MANDATORY LANGUAGE REQUIREMENT:
  You MUST generate ALL text (summary, titles, descriptions, location names) in ${language === "he" ? "HEBREW (עברית)" : "ENGLISH"}.
  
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

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
        },
      });

      const result = safeJsonParse(response.text || "{}");

      if (!result.itinerary || !Array.isArray(result.itinerary)) {
        res.status(502).json({
          error:
            "Failed to generate a valid itinerary. The AI logic could not resolve the destination or preferences.",
        });
        return;
      }

      res.json(result);
    } catch (err) {
      console.error("generate-itinerary error:", err);
      res.status(500).json({ error: "Failed to generate itinerary." });
    }
  });

  router.post("/analyze-expenses", async (req: AuthedRequest, res: Response) => {
    try {
      const { expenses, budgetLevel } = req.body || {};
      if (!Array.isArray(expenses) || typeof budgetLevel !== "string") {
        res.status(400).json({ error: "Invalid expenses payload." });
        return;
      }

      const prompt = `Analyze these travel expenses for a ${budgetLevel} trip: ${JSON.stringify(expenses as Expense[])}. Identify spending trends and potential savings.`;
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: prompt,
      });
      res.json({ text: response.text || "Analysis unavailable." });
    } catch (err) {
      console.error("analyze-expenses error:", err);
      res.status(500).json({ error: "Failed to analyze expenses." });
    }
  });

  router.post("/modify-itinerary-day", async (req: AuthedRequest, res: Response) => {
    try {
      const {
        day,
        instruction,
        destination,
        customInstructions,
        language = "en",
      } = req.body || {};

      if (
        !day ||
        typeof day !== "object" ||
        !Array.isArray(day.items) ||
        typeof instruction !== "string" ||
        typeof destination !== "string"
      ) {
        res.status(400).json({ error: "Invalid modify-itinerary-day payload." });
        return;
      }

      const typedDay = day as ItineraryDay;
      const dayContext = {
        dayNumber: typedDay.day,
        date: typedDay.date,
        currentItems: typedDay.items.map(
          ({ time, title, description, location, category }) => ({
            time,
            title,
            description,
            location,
            category,
          })
        ),
      };

      const prompt = `Act as an expert travel planner for ${destination}.
  
  User Request: "${instruction}"
  ${customInstructions ? `\nCRITICAL OVERALL TRIP PREFERENCES (MUST PRIORITIZE):\n"${customInstructions}"` : ""}

  Context (Current Schedule for Day ${typedDay.day}):
  ${JSON.stringify(dayContext)}

  Task:
  - Completely rewrite the items for Day ${typedDay.day} to satisfy the user request.
  - You can add, remove, or reorder items.
  - Keep the timeline logical.
  - LANGUAGE: Generate all text in ${language === "he" ? "HEBREW (עברית)" : "ENGLISH"}.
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

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
        },
      });

      const result = safeJsonParse(response.text || "{}");

      if (result && result.items) {
        result.items = result.items.map((item: any) => ({
          ...item,
          id: item.id || Math.random().toString(36).substr(2, 9),
        }));
      }

      res.json(result);
    } catch (err) {
      console.error("modify-itinerary-day error:", err);
      res.status(500).json({ error: "Failed to modify itinerary day." });
    }
  });

  router.post("/analyze-document", async (req: AuthedRequest, res: Response) => {
    try {
      const { base64, mimeType } = req.body || {};
      if (typeof base64 !== "string" || typeof mimeType !== "string" || !base64 || !mimeType) {
        res.status(400).json({ error: "Invalid document payload." });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: {
          parts: [
            { inlineData: { data: base64, mimeType } },
            {
              text: "Analyze this travel document. Provide a concise summary of the key details.",
            },
          ],
        },
      });
      res.json({ text: response.text || "No details extracted." });
    } catch (err) {
      console.error("analyze-document error:", err);
      res.status(500).json({ error: "Failed to analyze document." });
    }
  });

  router.post("/local-recommendations", async (req: AuthedRequest, res: Response) => {
    try {
      const { destination, type, coords } = req.body || {};
      if (typeof destination !== "string" || typeof type !== "string") {
        res.status(400).json({ error: "Invalid local-recommendations payload." });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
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
              latLng: coords
                ? { latitude: coords.latitude, longitude: coords.longitude }
                : undefined,
            },
          },
        },
      });

      const text = response.text || "";
      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const links =
        chunks
          .filter((chunk) => chunk.maps)
          .map((chunk) => ({
            title: chunk.maps!.title || "Location",
            uri: chunk.maps!.uri,
          })) || [];

      let locations: any[] = [];
      try {
        const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
        if (jsonMatch && jsonMatch[1]) {
          locations = JSON.parse(jsonMatch[1]);
        } else {
          const startIdx = text.indexOf("[");
          const endIdx = text.lastIndexOf("]");
          if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            locations = JSON.parse(text.substring(startIdx, endIdx + 1));
          }
        }
      } catch (e) {
        console.error("Failed to parse locations JSON", e);
      }

      locations = locations.map((loc) => ({
        ...loc,
        uri: `https://www.google.com/maps/search/${encodeURIComponent(loc.title + " " + destination)}`,
      }));

      const uniqueLocations = Array.from(
        new Map(locations.map((item) => [item.title, item])).values()
      );

      res.json({ text, links, locations: uniqueLocations });
    } catch (err) {
      console.error("local-recommendations error:", err);
      res.status(500).json({ error: "Failed to fetch local recommendations." });
    }
  });

  router.post("/search-destination-info", async (req: AuthedRequest, res: Response) => {
    try {
      const { destination, query } = req.body || {};
      if (typeof destination !== "string" || typeof query !== "string") {
        res.status(400).json({ error: "Invalid search-destination-info payload." });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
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
          toolConfig: { includeServerSideToolInvocations: true },
        },
      });

      const text = response.text || "";
      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const links =
        chunks
          .filter((chunk) => chunk.web)
          .map((chunk) => ({
            title: chunk.web!.title || "Source",
            uri: chunk.web!.uri,
          })) || [];

      let locations: any[] = [];
      try {
        const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
        if (jsonMatch && jsonMatch[1]) {
          locations = JSON.parse(jsonMatch[1]);
        } else {
          const startIdx = text.indexOf("[");
          const endIdx = text.lastIndexOf("]");
          if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            locations = JSON.parse(text.substring(startIdx, endIdx + 1));
          }
        }
      } catch (e) {
        console.error("Failed to parse locations JSON", e);
      }

      locations = locations.map((loc) => ({
        ...loc,
        uri: `https://www.google.com/maps/search/${encodeURIComponent(loc.title + " " + destination)}`,
      }));

      res.json({ text, links, locations });
    } catch (err) {
      console.error("search-destination-info error:", err);
      res.status(500).json({ error: "Failed to search destination info." });
    }
  });

  router.post("/chat/stream", async (req: AuthedRequest, res: Response) => {
    try {
      const { sessionId, language = "en", destination, message } = req.body || {};
      if (typeof sessionId !== "string" || !sessionId || message === undefined) {
        res.status(400).json({ error: "Invalid chat stream request." });
        return;
      }

      const chat = getOrCreateChatSession(
        req.uid!,
        sessionId,
        language === "he" ? "he" : "en",
        typeof destination === "string" ? destination : undefined
      );
      if (!chat) {
        res.status(403).json({ error: "Chat session access denied." });
        return;
      }

      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("X-Accel-Buffering", "no");

      const stream = await chat.sendMessageStream({ message });
      const collectedFunctionCalls: any[] = [];
      let lastChunkHadFunctionCalls = false;

      for await (const chunk of stream) {
        const chunkCalls = chunk.functionCalls;
        if (chunkCalls && chunkCalls.length > 0) {
          collectedFunctionCalls.push(...chunkCalls);
          lastChunkHadFunctionCalls = true;
        } else {
          lastChunkHadFunctionCalls = false;
        }
        const payload: { text?: string; functionCalls?: any[] } = {};
        if (chunk.text) payload.text = chunk.text;
        if (chunkCalls && chunkCalls.length > 0) {
          payload.functionCalls = chunkCalls;
        }
        res.write(JSON.stringify(payload) + "\n");
      }

      if (collectedFunctionCalls.length > 0 && !lastChunkHadFunctionCalls) {
        res.write(
          JSON.stringify({ text: "", functionCalls: collectedFunctionCalls }) +
            "\n"
        );
      }

      res.end();
    } catch (err) {
      console.error("chat/stream error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Chat stream failed." });
      } else {
        res.end();
      }
    }
  });

  router.post("/chat/message", async (req: AuthedRequest, res: Response) => {
    try {
      const { sessionId, language = "en", destination, message } = req.body || {};
      if (typeof sessionId !== "string" || !sessionId || message === undefined) {
        res.status(400).json({ error: "Invalid chat message request." });
        return;
      }

      const chat = getOrCreateChatSession(
        req.uid!,
        sessionId,
        language === "he" ? "he" : "en",
        typeof destination === "string" ? destination : undefined
      );
      if (!chat) {
        res.status(403).json({ error: "Chat session access denied." });
        return;
      }

      const response = await chat.sendMessage({ message });
      res.json({
        text: response.text || "",
        functionCalls: response.functionCalls || [],
      });
    } catch (err) {
      console.error("chat/message error:", err);
      res.status(500).json({ error: "Chat message failed." });
    }
  });

  router.post("/generate-speech", async (req: AuthedRequest, res: Response) => {
    try {
      const { text } = req.body || {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Invalid speech text." });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
          },
        },
      });
      const data =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || "";
      res.json({ audio: data });
    } catch (err) {
      console.error("generate-speech error:", err);
      res.status(500).json({ error: "Failed to generate speech." });
    }
  });

  router.post("/traffic-routes", async (req: AuthedRequest, res: Response) => {
    try {
      const { destination, items } = req.body || {};
      if (typeof destination !== "string" || !Array.isArray(items)) {
        res.status(400).json({ error: "Invalid traffic-routes payload." });
        return;
      }

      const stops = (items as ItineraryItem[]).map((i) => i.location).join(", ");
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: `Analyze traffic in ${destination} between: ${stops}.`,
        config: { tools: [{ googleMaps: {} }] },
      });
      const links =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks
          ?.filter((chunk) => chunk.maps)
          ?.map((chunk) => ({
            title: chunk.maps!.title || "Route",
            uri: chunk.maps!.uri,
          })) || [];
      res.json({ text: response.text || "Traffic info unavailable.", links });
    } catch (err) {
      console.error("traffic-routes error:", err);
      res.status(500).json({ error: "Failed to analyze traffic routes." });
    }
  });

  router.post("/optimize-day-order", async (req: AuthedRequest, res: Response) => {
    try {
      const { day, destination } = req.body || {};
      if (
        !day ||
        typeof day !== "object" ||
        !Array.isArray(day.items) ||
        typeof destination !== "string"
      ) {
        res.status(400).json({ error: "Invalid optimize-day-order payload." });
        return;
      }

      const typedDay = day as ItineraryDay;
      const ai = getAiClient();
      const groundingResponse = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: `Suggest the most efficient route for the following locations in ${destination}: ${typedDay.items.map((i) => i.location).join(", ")}. Consider minimizing travel time, logical flow, and potential traffic.`,
        config: { tools: [{ googleMaps: {} }] },
      });
      const links =
        groundingResponse.candidates?.[0]?.groundingMetadata?.groundingChunks
          ?.filter((chunk) => chunk.maps)
          ?.map((chunk) => ({
            title: chunk.maps!.title || "Waypoint",
            uri: chunk.maps!.uri,
          })) || [];

      const reorderResponse = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: `Re-order these itinerary items to minimize travel time and ensure a logical flow, considering potential traffic. Use the following efficiency analysis as a guide: "${groundingResponse.text}". 
    
    IMPORTANT: You must adjust the 'time' field of each item to reflect a realistic schedule based on the new order and estimated travel times. Ensure the times are sequential.
    
    RETURN JSON ARRAY OF ITEMS ONLY. Items: ${JSON.stringify(typedDay.items)}`,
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
                  properties: {
                    lat: { type: Type.NUMBER },
                    lng: { type: Type.NUMBER },
                  },
                  required: ["lat", "lng"],
                },
                category: { type: Type.STRING },
                costEstimate: { type: Type.NUMBER },
              },
              required: [
                "id",
                "time",
                "title",
                "description",
                "location",
                "category",
                "coordinates",
              ],
            },
          },
        },
      });

      res.json({
        items: safeJsonParse(reorderResponse.text || "[]", []),
        rationale: groundingResponse.text || "Optimized.",
        links,
      });
    } catch (err) {
      console.error("optimize-day-order error:", err);
      res.status(500).json({ error: "Failed to optimize day order." });
    }
  });

  router.post("/generate-place-image", async (req: AuthedRequest, res: Response) => {
    const { title, location } = req.body || {};
    if (typeof title !== "string" || typeof location !== "string") {
      res.status(400).json({ error: "Invalid generate-place-image payload." });
      return;
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-image-preview",
        contents: {
          parts: [
            {
              text: `A highly realistic, professional travel photography shot of ${title} in ${location}. 
          The image should capture the specific architectural style, natural landscape, and local atmosphere. 
          No text, logos, or watermarks.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9",
            imageSize: "1K",
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData) {
          res.json({
            imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
          });
          return;
        }
      }
      res.json({ imageUrl: null });
    } catch (e) {
      console.error("Failed to generate place image", e);
      try {
        const ai = getAiClient();
        const fallbackResponse = await ai.models.generateContent({
          model: "gemini-flash-image",
          contents: {
            parts: [
              {
                text: `A highly realistic, professional travel photography shot of ${title} in ${location}. 
            The image should capture the specific architectural style, natural landscape, and local atmosphere. 
            No text, logos, or watermarks.`,
              },
            ],
          },
          config: {
            imageConfig: {
              aspectRatio: "16:9",
            },
          },
        });
        const fallbackParts =
          fallbackResponse.candidates?.[0]?.content?.parts || [];
        for (const part of fallbackParts) {
          if (part.inlineData) {
            res.json({
              imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
            });
            return;
          }
        }
      } catch (fallbackError) {
        console.error("Place image generation fallback failed", fallbackError);
      }
      res.json({ imageUrl: null });
    }
  });

  router.post("/search-map-pois", async (req: AuthedRequest, res: Response) => {
    try {
      const { destination, query } = req.body || {};
      if (typeof destination !== "string" || typeof query !== "string") {
        res.status(400).json({ error: "Invalid search-map-pois payload." });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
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
          tools: [{ googleMaps: {} }],
        },
      });

      const text = response.text || "";
      let locations: any[] = [];

      try {
        const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
        if (jsonMatch && jsonMatch[1]) {
          locations = JSON.parse(jsonMatch[1]);
        } else {
          const startIdx = text.indexOf("[");
          const endIdx = text.lastIndexOf("]");
          if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            locations = JSON.parse(text.substring(startIdx, endIdx + 1));
          }
        }
      } catch (e) {
        console.error("Failed to parse locations JSON", e);
      }

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const mapChunks = chunks.filter((chunk) => chunk.maps);

      locations = locations.map((loc) => {
        const matchedChunk = mapChunks.find(
          (c) =>
            c.maps!.title?.toLowerCase().includes(loc.title.toLowerCase()) ||
            loc.title.toLowerCase().includes(c.maps!.title?.toLowerCase() || "")
        );
        return {
          ...loc,
          uri:
            matchedChunk?.maps!.uri ||
            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc.title + " " + destination)}`,
        };
      });

      res.json({
        text: text.replace(/```json\n[\s\S]*?\n```/, "").trim(),
        links: locations.map((l) => ({ title: l.title, uri: l.uri })),
        locations,
      });
    } catch (err) {
      console.error("search-map-pois error:", err);
      res.status(500).json({ error: "Failed to search map POIs." });
    }
  });

  router.post("/location-suggestions", async (req: AuthedRequest, res: Response) => {
    const { query, context } = req.body || {};
    if (typeof query !== "string" || query.length < 2) {
      res.json({ suggestions: [] });
      return;
    }

    const prompt = `Find exactly 5 location suggestions for the search query: "${query}" ${context ? `in the context of ${context}` : ""}.
  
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
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: { includeServerSideToolInvocations: true },
        },
      });

      res.json({ suggestions: safeJsonParse(response.text || "[]", []) });
    } catch (e) {
      console.error("Autocomplete failed", e);
      res.json({ suggestions: [] });
    }
  });

  router.post("/find-real-image", async (req: AuthedRequest, res: Response) => {
    const { query } = req.body || {};
    if (typeof query !== "string" || !query.trim()) {
      res.json({ imageUrl: null });
      return;
    }
    const imageUrl = await findRealImageUrlInternal(query);
    res.json({ imageUrl });
  });

  router.post("/search-real-images", async (req: AuthedRequest, res: Response) => {
    const { query } = req.body || {};
    if (typeof query !== "string" || !query.trim()) {
      res.json({ images: [] });
      return;
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-flash-latest",
        contents: `Find multiple distinct high-quality image URLs for: "${query}". Use Google Search to find real sources like Wikimedia and Unsplash.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const results: string[] = [];

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const chunk of chunks) {
        if (
          chunk.web &&
          (chunk.web.uri.includes(".jpg") ||
            chunk.web.uri.includes(".png") ||
            chunk.web.uri.includes("photo-"))
        ) {
          results.push(chunk.web.uri);
        }
      }

      const text = response.text || "";
      const urlMatches = text.match(
        /https?:\/\/[^\s"']+(?:\.jpg|\.png|photo-[^\s"']+)/gi
      );
      if (urlMatches) {
        results.push(...urlMatches);
      }

      res.json({ images: [...new Set(results)].slice(0, 10) });
    } catch (e) {
      console.error("Failed to search real images", e);
      res.json({ images: [] });
    }
  });

  router.post("/generate-image", async (req: AuthedRequest, res: Response) => {
    const { prompt } = req.body || {};
    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Invalid image prompt." });
      return;
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-image-preview",
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9",
            imageSize: "1K",
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData) {
          res.json({
            imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
          });
          return;
        }
      }
      res.json({ imageUrl: "" });
    } catch (error) {
      console.error("AI Image generation failed", error);
      try {
        const ai = getAiClient();
        const fallbackResponse = await ai.models.generateContent({
          model: "gemini-flash-image",
          contents: {
            parts: [{ text: prompt }],
          },
          config: {
            imageConfig: {
              aspectRatio: "16:9",
            },
          },
        });
        const fallbackParts =
          fallbackResponse.candidates?.[0]?.content?.parts || [];
        for (const part of fallbackParts) {
          if (part.inlineData) {
            res.json({
              imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
            });
            return;
          }
        }
      } catch (fallbackError) {
        console.error("Image generation fallback failed", fallbackError);
      }
      res.json({ imageUrl: "" });
    }
  });

  router.post("/generate-cover-image", async (req: AuthedRequest, res: Response) => {
    const { prompt } = req.body || {};
    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Invalid cover image prompt." });
      return;
    }

    try {
      const realImg = await findRealImageUrlInternal(prompt);
      if (realImg) {
        res.json({ imageUrl: realImg });
        return;
      }
    } catch (e) {
      console.error("Failed to find real cover image", e);
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-image-preview",
        contents: {
          parts: [
            {
              text: `A cinematic, high-end travel photography cover image for: ${prompt}. Capturing iconic landscapes and colors. No text.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9",
            imageSize: "1K",
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData) {
          res.json({
            imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
          });
          return;
        }
      }
      res.json({ imageUrl: "" });
    } catch (error) {
      console.error("Image generation failed", error);
      try {
        const ai = getAiClient();
        const fallbackResponse = await ai.models.generateContent({
          model: "gemini-flash-image",
          contents: {
            parts: [
              {
                text: `A cinematic, high-end travel photography cover image for: ${prompt}. Capturing iconic landscapes and colors. No text.`,
              },
            ],
          },
          config: {
            imageConfig: {
              aspectRatio: "16:9",
            },
          },
        });
        const fallbackParts =
          fallbackResponse.candidates?.[0]?.content?.parts || [];
        for (const part of fallbackParts) {
          if (part.inlineData) {
            res.json({
              imageUrl: `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`,
            });
            return;
          }
        }
      } catch (fe) {
        console.error("Image generation fallback failed", fe);
      }
      res.json({ imageUrl: "" });
    }
  });

  // JSON error handler for body-parser errors (e.g., 413 Payload Too Large or malformed JSON)
  router.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === "entity.too.large" || err?.status === 413) {
      res.status(413).json({ error: "Request body exceeds the 1mb limit." });
      return;
    }
    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ error: "Invalid JSON payload." });
      return;
    }
    next(err);
  });

  return router;
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  const PORT = Number(process.env.PORT) || 3000;

  // Security headers compatible with Firebase Auth popup & Google Sign-In
  app.use((req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://unpkg.com https://esm.sh; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com https://*.gstatic.com https://unpkg.com; " +
        "font-src 'self' https://fonts.gstatic.com data:; " +
        "img-src 'self' data: blob: https:; " +
        "connect-src 'self' https: wss:; " +
        "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.web.app https://*.firebase.com https://apis.google.com https://*.google.com https://*.googleapis.com; " +
        "child-src 'self' blob: https://accounts.google.com https://*.firebaseapp.com https://*.web.app https://*.firebase.com https://apis.google.com https://*.google.com https://*.googleapis.com; " +
        "worker-src 'self' blob:; " +
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.run.app;"
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Basic API Health route
  app.get("/api/health", (req, res) => {
    res.json({ status: "Security headers are active!" });
  });

  // Server-side AI routes protected by Firebase Auth and per-user rate limiting
  app.use("/api/ai", createAiRouter());

  // Return JSON 404 for unknown API paths instead of SPA HTML
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.argv[1]?.endsWith(".cjs") ||
    Boolean(process.env.K_SERVICE);

  // Vite middleware for development
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // For Production: serve static assets while avoiding stale index.html caching
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          }
        },
      })
    );

    // Catch-all route to serve the SPA for any unhandled GET requests
    app.use((req, res, next) => {
      if (req.method === "GET" || req.method === "HEAD") {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.sendFile(path.join(distPath, "index.html"));
      } else {
        next();
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
