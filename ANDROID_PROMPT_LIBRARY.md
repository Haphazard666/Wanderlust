# Wanderlust Android App - Prompt Library

This document contains a curated, step-by-step sequence of prompts designed to recreate the Wanderlust web application as a **native Android application** using Google AI Studio. 

These prompts assume standard modern Android architecture: **Kotlin, Jetpack Compose, Room, Kotlin Coroutines, Play Services (Location/Maps), and the native Gemini SDK.**

---

## Phase 1: Architecture, Data & Offline-First Storage
*Breaking down the data layer to ensure robust offline functionality before we build the UI.*

**Prompt 1.1: Core Entities**
> "Build the core data models for a travel planning Android app using Kotlin. Create Room entity data classes for `Trip`, `ItineraryDay`, `ItineraryItem`, and `Expense`. Use TypeConverters for complex types like lists of strings or coordinates (Lat/Lng) to ensure they can be stored in SQLite."

**Prompt 1.2: Database setup and DAOs**
> "Create the Room Database class (`WanderDatabase`). Then, write the DAOs (Data Access Objects) utilizing Kotlin Coroutines and Flows. Include queries to fetch a Trip with all its nested Days and Items (`@Transaction @Query`). Ensure proper conflict resolution strategies for offline edits."

---

## Phase 2: Authentication & Cloud Syncing
*Connecting to Firebase for authentication and remote syncing.*

**Prompt 2.1: Authentication Layer**
> "Implement a Firebase Authentication repository in Kotlin. Provide suspend functions for Email/Password sign-up and login. Create a Jetpack Compose `AuthScreen` that handles the UI for this flow and reacts to the asynchronous authentication state changes."

**Prompt 2.2: Firestore Sync Repository**
> "Create a `SyncRepository` that seamlessly syncs our local Room Database `Trip` data with Firebase Firestore. It should upload local changes to the cloud when online, and observe Firestore snapshot listeners to insert remote changes back into the local Room database. Handle merge conflicts favoring the most recent timestamp."

---

## Phase 3: Multilingual Dashboard (Compose)
*Building the main UI shell and multilingual capabilities.*

**Prompt 3.1: Navigation Setup**
> "Set up a Jetpack Compose `NavHost` with a bottom navigation bar. Create placeholder screens for 'Trips', 'Explore', and 'Profile'. Implement a seamless Glassmorphism-inspired theme using customized Colors, Shapes, and Typography in Compose."

**Prompt 3.2: Multilingual Support**
> "Configure the app to support dynamic language switching between English (LTR) and Hebrew (RTL). Create a settings toggle that updates the Compose `LocalLayoutDirection` and standard Android `strings.xml` resources dynamically, providing a fluid localization experience."

**Prompt 3.3: Trip Listing UI**
> "Design a `TripCard` Composable for the 'Trips' screen. It should display a hero image, the destination, dates, and budget. Hook it up to collect the Flow of Trips from the Room ViewModel and ensure smooth scrolling utilizing `LazyColumn`."

---

## Phase 4: Gemini Service & AI Automations
*Breaking the AI integrations into manageable execution steps.*

**Prompt 4.1: Itinerary Generation API**
> "Integrate the Google AI native SDK for Android (`@google/genai`). Create a `GeminiService` class using `gemini-3.1-pro-preview`. Write a suspend function that takes a destination string and returns a structured, multi-day JSON itinerary, parsed directly into our local Kotlin data classes using Gson/Moshi."

**Prompt 4.2: Location Normalization**
> "Add a specific function to the `GeminiService` that acts as a natural language location normalizer. It should take messy user input (e.g., in Hebrew or English) and use structured output to return an exact localized display name and geographic coordinates (Lat/Lng)."

---

## Phase 5: Location Autocomplete & Maps Platform
*Mapping out the itinerary visually.*

**Prompt 5.1: Map Compose Setup**
> "Integrate the standard Google Maps SDK (`com.google.maps.android:maps-compose`). Create an `ItineraryMap` composable. Read from the currently selected `Trip` state and place Custom Markers for every `ItineraryItem` on the map based on their coordinates."

**Prompt 5.2: Polylines & Navigation**
> "Enhance the `ItineraryMap` by drawing Polylines that connect the itinerary items in chronological order per day. Use distinct stroke colors for different days to distinguish the schedule visually."

**Prompt 5.3: POI Search**
> "Implement an Autocomplete search bar using the Places API for Android. Let users search for nearby POIs (Points of Interest), display the results in a Compose Dropdown, and allow them to append selected POIs directly into their itinerary schedule."

---

## Phase 6: Native Background Location Tracking
*Enhancing the mobile experience with real-world spatial awareness.*

**Prompt 6.1: Location Permissions**
> "Implement Android location permissions in Jetpack Compose (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, and `ACCESS_BACKGROUND_LOCATION`). Provide an elegant UI permission-request flow explaining why background location is needed for the trip companion."

**Prompt 6.2: Background Tracking Service**
> "Create an Android `ForegroundService` that uses the `FusedLocationProviderClient` to track the user's ongoing location even when the app is minimized. The service should publish location updates via a robust Kotlin `SharedFlow`."

**Prompt 6.3: Proximity Alerts (Geofencing)**
> "Connect the background location flow to the active day's itinerary. Compare the user's current coordinates with the coordinates of the next scheduled `ItineraryItem`. Trigger a local Android Notification when the user is within 500 meters of their next destination, seamlessly guiding their trip."

---

## Phase 7: The AI Concierge Chatbot
*Natural language editing on the go.*

**Prompt 7.1: Chat UI**
> "Build a floating 'AI Concierge' Chat UI in Jetpack Compose, consisting of a message history `LazyColumn` and a text input field pinned to the bottom. Add loading indicators for AI response generation."

**Prompt 7.2: Chat Session & Function Calling**
> "Integrate a Gemini Chat Session that maintains the context of the user's current Trip. Provide the model with 'Function Calling' / Tool declarations in Kotlin. Allow the AI to automatically run `insert` or `update` Room DAO functions when the user asks to 'add dinner at 8 PM' or 'move the museum to tomorrow', validating the change with the user."

---

## Phase 8: Financial / Expense Tracking
*Keeping track of travel budgets.*

**Prompt 8.1: Expense Aggregation**
> "Implement an Expense Tracking screen in Jetpack Compose. Write ViewModel logic to aggregate `costEstimate` fields from the active `Trip`'s items. Display a summary breakdown categorized by 'Flights', 'Lodging', 'Food', and 'Activities'."
