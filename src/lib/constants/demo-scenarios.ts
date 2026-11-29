import { DemoScenario } from "@/types";

/**
 * Clearly labelled Hackathon Demonstration Scenarios.
 * These are pre-scripted walkthroughs so judges can test the full 10-step voice
 * journey even without external LLM API keys configured.
 */
export const HACKATHON_DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "demo-farmer-gujarati-weather",
    title: "1. Farmer Asks Tomorrow's Weather in Gujarati",
    category: "farmer",
    badge: "DEMO SCENARIO • GUJARATI VOICE",
    languageLabel: "Gujarati (ગુજરાતી)",
    speechLangCode: "gu-IN",
    userTranscript: "મને આવતીકાલનું હવામાન જણાવો.",
    detectedLanguages: ["Gujarati (ગુજરાતી)"],
    intentSummary: "Weather Forecast Request (Farmer Saathi -> Live Open-Meteo Lookup)",
    assistantResponse:
      "[DEMO MODE] નમસ્તે ખેડૂત ભાઈ! આવતીકાલે અમદાવાદ અને આસપાસના વિસ્તારમાં હવામાન સ્વચ્છથી આંશિક વાદળછાયું રહેવાની શક્યતા છે. દિવસનું મહત્તમ તાપમાન આશરે 31°C અને લઘુત્તમ 19°C રહી શકે છે. સવારે સિંચાઈ કરવી વધુ ફાયદાકારક રહેશે.",
    responseSpeechLang: "gu-IN",
    useLiveWeatherLocation: "Ahmedabad",
  },
  {
    id: "demo-shopkeeper-hindi-sale",
    title: "2. Shopkeeper Records Daily Sales in Hindi",
    category: "shopkeeper",
    badge: "DEMO SCENARIO • HINDI VOICE + CONFIRMATION",
    languageLabel: "Hindi / Hinglish (हिन्दी)",
    speechLangCode: "hi-IN",
    userTranscript: "Aaj 2500 rupaye ki sale hui.",
    detectedLanguages: ["Hindi (Romanized / Hinglish)"],
    intentSummary: "Record Business Sale (Requires Explicit User Confirmation)",
    assistantResponse:
      "[DEMO MODE] Namaste! Maine suna ki aaj ₹2,500 ki sale hui hai. Kripya neeche diye gaye card mein rakam (₹2,500) aur item check karke 'Confirm & Save' dabayein — bina aapki manjoori ke main hisab save nahi karoonga.",
    responseSpeechLang: "hi-IN",
    pendingAction: {
      type: "transaction",
      transactionType: "sale",
      amount: 2500,
      item: "Daily Shop Sale",
      notes: "Recorded via Demo Mode voice scenario",
      needsClarification: false,
    },
  },
  {
    id: "demo-senior-scheme-gujarati",
    title: "3. Senior Citizen Asks About a Government Scheme",
    category: "senior",
    badge: "DEMO SCENARIO • VERIFIED YOJANA INFO",
    languageLabel: "English + Gujarati Explanation",
    speechLangCode: "gu-IN",
    userTranscript: "Can you explain Ayushman Bharat scheme in Gujarati for senior citizens?",
    detectedLanguages: ["English", "Gujarati Output"],
    intentSummary: "Government Scheme Explanation (Yojana Saathi Verified Portal)",
    assistantResponse:
      "[DEMO MODE] નમસ્તે વડીલ! આયુષ્માન ભારત (PM-JAY) યોજના હેઠળ 70 વર્ષ કે તેથી વધુ ઉંમરના તમામ વરિષ્ઠ નાગરિકોને 'આયુષ્માન વય વંદના કાર્ડ' દ્વારા દર વર્ષે ₹5 લાખ સુધીની મફત હોસ્પિટલ સારવારનો લાભ મળે છે. જરૂરી દસ્તાવેજો: આધાર કાર્ડ અને મોબાઈલ નંબર. સત્તાવાર વેબસાઇટ: pmjay.gov.in અથવા હેલ્પલાઇન 14555.",
    responseSpeechLang: "gu-IN",
    relatedSchemeId: "pm-jay",
  },
  {
    id: "demo-multilingual-codeswitch",
    title: "4. Mixed Gujarati + Hindi + English Code-Switching",
    category: "citizen",
    badge: "DEMO SCENARIO • CODE-SWITCHING",
    languageLabel: "Gujarati + Hindi + English Mix",
    speechLangCode: "hi-IN",
    userTranscript:
      "Kal Ahmedabad mein weather kaisa rahega? Aur mara dukan ma 800 nu kharch lakhjo.",
    detectedLanguages: ["Hindi", "English", "Gujarati"],
    intentSummary: "Multi-Intent Code-Switching (Weather Query + Expense Confirmation)",
    assistantResponse:
      "[DEMO MODE] Bilkul samajh gaya! 1) Kal Ahmedabad ka live weather aap neeche card mein dekh sakte hain. 2) Aapne kaha ki dukan mein ₹800 ka kharch (expense) hua hai — kripya amount ₹800 confirm karein tabhi main aapke Business Saathi khate mein save karoonga.",
    responseSpeechLang: "hi-IN",
    useLiveWeatherLocation: "Ahmedabad",
    pendingAction: {
      type: "transaction",
      transactionType: "expense",
      amount: 800,
      item: "Dukan Expense",
      notes: "Code-switched Gujarati/Hindi/English Demo",
      needsClarification: false,
    },
  },
];
