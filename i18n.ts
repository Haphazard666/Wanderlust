
export type Language = 'en' | 'he';

export interface Translations {
  [key: string]: {
    en: string;
    he: string;
  };
}

export const translations: Translations = {
  // General
  app_name: {
    en: 'Wandererlust AI',
    he: 'וונדררלוסט AI'
  },
  tagline: {
    en: 'AI-Powered Travel Planning',
    he: 'תכנון טיולים מבוסס בינה מלאכותית'
  },
  welcome: {
    en: 'Welcome back',
    he: 'ברוך הבא'
  },
  
  // Sidebar
  my_trips: {
    en: 'My Trips',
    he: 'הטיולים שלי'
  },
  explore: {
    en: 'Explore',
    he: 'גלה'
  },
  community: {
    en: 'Community',
    he: 'קהילה'
  },
  settings: {
    en: 'Settings',
    he: 'הגדרות'
  },
  logout: {
    en: 'Logout',
    he: 'התנתק'
  },
  
  // Trip Creation
  create_trip: {
    en: 'Create New Trip',
    he: 'צור טיול חדש'
  },
  destination_label: {
    en: 'Where to?',
    he: 'לאן מטיילים?'
  },
  destination_placeholder: {
    en: 'City, Country, or Region',
    he: 'עיר, מדינה, או אזור'
  },
  start_date: {
    en: 'Start Date',
    he: 'תאריך התחלה'
  },
  end_date: {
    en: 'End Date',
    he: 'תאריך סיום'
  },
  travelers: {
    en: 'Travelers',
    he: 'מספר מטיילים'
  },
  pace: {
    en: 'Pace',
    he: 'קצב הטיול'
  },
  budget: {
    en: 'Budget',
    he: 'תקציב'
  },
  interests: {
    en: 'Interests',
    he: 'תחומי עניין'
  },
  generate_btn: {
    en: 'Generate Itinerary',
    he: 'צור מסלול טיול'
  },
  
  // Itinerary View
  itinerary: {
    en: 'Itinerary',
    he: 'מסלול הטיול'
  },
  day: {
    en: 'Day',
    he: 'יום'
  },
  summary: {
    en: 'Summary',
    he: 'סיכום'
  },
  expenses: {
    en: 'Expenses',
    he: 'הוצאות'
  },
  documents: {
    en: 'Documents',
    he: 'מסמכים'
  },
  export: {
    en: 'Export',
    he: 'ייצוא'
  },
  
  // Auth
  sign_in: {
    en: 'Sign In',
    he: 'התחבר'
  },
  sign_up: {
    en: 'Sign Up',
    he: 'הרשמה'
  },
  email_placeholder: {
    en: 'nomad@wandererlust.ai',
    he: 'nomad@wandererlust.ai'
  },
  password: {
    en: 'Password',
    he: 'סיסמה'
  },
  continue_google: {
    en: 'Continue with Google',
    he: 'המשך עם גוגל'
  },
  
  // Chat
  chat_placeholder: {
    en: 'Ask to fine-tune your trip...',
    he: 'שאל כדי לדייק את הטיול שלך...'
  },
  concierge_intro: {
    en: 'Hi! I\'m your Wandererlust AI concierge. How can I perfect your itinerary today?',
    he: 'מה קורה! אני עוזר הטיולים האישי שלך. איך אני יכול לשפר את המסלול שלך היום?'
  },
  
  // Profile
  profile_title: {
    en: 'Traveler Profile',
    he: 'פרופיל מטייל'
  },
  profile_tagline: {
    en: "Personalize your AI assistant's logic and planning style.",
    he: 'התאם אישית את סגנון התכנון וההיגיון של עוזר ה-AI שלך.'
  },
  save_identity: {
    en: 'Save Identity',
    he: 'שמור זהות'
  },
  saved: {
    en: 'Saved',
    he: 'נשמר'
  },
  personal_details: {
    en: 'Personal Details',
    he: 'פרטים אישיים'
  },
  first_name: {
    en: 'First Name',
    he: 'שם פרטי'
  },
  last_name: {
    en: 'Last Name',
    he: 'שם משפחה'
  },
  age_group: {
    en: 'Age Group',
    he: 'קבוצת גיל'
  },
  select_age: {
    en: 'Select Age Group',
    he: 'בחר קבוצת גיל'
  },
  travel_style: {
    en: 'Travel Style',
    he: 'סגנון טיול'
  },
  select_style: {
    en: 'Select Style',
    he: 'בחר סגנון'
  },
  activity_interests: {
    en: 'Activity Interests',
    he: 'תחומי עניין'
  },
  about_me: {
    en: 'About Me',
    he: 'קצת עלי'
  },
  bio_placeholder: {
    en: 'I love hidden coffee shops and long coastal drives...',
    he: 'אני אוהב בתי קפה נסתרים ונסיעות ארוכות לאורך החוף...'
  },
  upload_photo: {
    en: 'Upload Photo',
    he: 'העלה תמונה'
  },
  randomize: {
    en: 'Randomize',
    he: 'אקראי'
  },
  
  // Auth Extra
  auth_headline: {
    en: 'Plan Your Next Great Story.',
    he: 'תכנן את הסיפור הגדול הבא שלך.'
  },
  auth_subheadline: {
    en: 'Join thousands of nomads using Gemini-powered itineraries to explore the unknown.',
    he: 'הצטרף לאלפי נוודים המשתמשים במסלולים מבוססי Gemini כדי לחקור את הלא נודע.'
  },
  auth_welcome_back: {
    en: 'Welcome Back',
    he: 'ברוך השב'
  },
  auth_start_quest: {
    en: 'Start Your Quest',
    he: 'התחל את המסע שלך'
  },
  auth_sign_in_desc: {
    en: 'Sign in to access your planned expeditions.',
    he: 'התחבר כדי לגשת למסעות המתוכננים שלך.'
  },
  auth_sign_up_desc: {
    en: 'Create an account to begin your journey.',
    he: 'צור חשבון כדי להתחיל את המסע שלך.'
  },
  google_integration: {
    en: 'Official Google identity integration',
    he: 'אינטגרציה רשמית עם Google Identity'
  },
  use_credentials: {
    en: 'Or Use Credentials',
    he: 'או השתמש בפרטי התחברות'
  },
  no_account: {
    en: "Don't have an account? Sign Up Free",
    he: '?אין לך חשבון? הרשם בחינם'
  },
  already_member: {
    en: "Already an explorer? Sign In",
    he: 'כבר חבר? התחבר כאן'
  },
  welcome_user: {
    en: 'Welcome',
    he: 'ברוך הבא'
  },
  auth_success: {
    en: 'Authentication successful.',
    he: 'התחברת בהצלחה.'
  },
  activate_ai: {
    en: 'Activate AI Engine',
    he: 'הפעל את מנוע ה-AI'
  },
  ai_desc: {
    en: 'To use high-end planning models like Gemini 3 Pro, you must select an API key from a billing-enabled project.',
    he: 'כדי להשתמש במודלים מתקדמים, עליך לבחור מפתח API מפרויקט עם חיוב מופעל.'
  },
  mandatory_setup: {
    en: 'Mandatory Setup',
    he: 'הגדרה חובה'
  },
  billing_alert: {
    en: 'Please ensure your selected project has billing enabled in the Google Cloud Console.',
    he: 'בבקשה וודא שבפרויקט שבחרת מופעל חיוב ב-Google Cloud.'
  },
  authorize_ai: {
    en: 'Authorize AI Project',
    he: 'אשר פרויקט AI'
  },
  powered_by: {
    en: 'Powered by Gemini 3 Reasoning Engine',
    he: 'מופעל על ידי מנוע Gemini 3'
  }
};

export const useTranslation = (lang: Language) => {
  const t = (key: string): string => {
    return translations[key]?.[lang] || key;
  };
  return { t, lang, isRTL: lang === 'he' };
};
