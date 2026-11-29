import { LanguageCode, UserCategory } from "@/types";

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  bcp47: string;
  ttsVoicesHint: string[];
  samplePhrase: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: "auto",
    name: "Auto Detect (Multilingual)",
    nativeName: "Auto / मिक्स",
    bcp47: "hi-IN",
    ttsVoicesHint: ["hi-IN", "en-IN", "gu-IN"],
    samplePhrase: "Kal Ahmedabad mein weather kaisa rahega?",
  },
  {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    bcp47: "hi-IN",
    ttsVoicesHint: ["hi-IN", "hi"],
    samplePhrase: "Aaj 2500 rupaye ki sale hui.",
  },
  {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    bcp47: "gu-IN",
    ttsVoicesHint: ["gu-IN", "gu", "hi-IN"],
    samplePhrase: "મને આવતીકાલનું હવામાન જણાવો.",
  },
  {
    code: "en",
    name: "English (India)",
    nativeName: "English",
    bcp47: "en-IN",
    ttsVoicesHint: ["en-IN", "en-GB", "en-US"],
    samplePhrase: "Can you explain PM-KISAN scheme in simple words?",
  },
  {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    bcp47: "mr-IN",
    ttsVoicesHint: ["mr-IN", "mr", "hi-IN"],
    samplePhrase: "उद्या पुण्यात पाऊस पडेल का?",
  },
  {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    bcp47: "ta-IN",
    ttsVoicesHint: ["ta-IN", "ta"],
    samplePhrase: "நாளை வானிலை எப்படி இருக்கும்?",
  },
  {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    bcp47: "te-IN",
    ttsVoicesHint: ["te-IN", "te"],
    samplePhrase: "రేపు వాతావరణం ఎలా ఉంటుంది?",
  },
  {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    bcp47: "bn-IN",
    ttsVoicesHint: ["bn-IN", "bn-BD", "bn"],
    samplePhrase: "আগামীকালের আবহাওয়া কেমন থাকবে?",
  },
  {
    code: "kn",
    name: "Kannada",
    nativeName: "ಕನ್ನಡ",
    bcp47: "kn-IN",
    ttsVoicesHint: ["kn-IN", "kn"],
    samplePhrase: "ನಾಳೆ ಹವಾಮಾನ ಹೇಗಿರುತ್ತದೆ?",
  },
  {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    bcp47: "pa-IN",
    ttsVoicesHint: ["pa-IN", "pa", "hi-IN"],
    samplePhrase: "ਕੱਲ੍ਹ ਮੌਸਮ ਕਿਹੋ ਜਿਹਾ ਰਹੇਗਾ?",
  },
  {
    code: "ml",
    name: "Malayalam",
    nativeName: "മലയാളം",
    bcp47: "ml-IN",
    ttsVoicesHint: ["ml-IN", "ml"],
    samplePhrase: "നാളെ കാലാവസ്ഥ എങ്ങനെയായിരിക്കും?",
  },
];

export const UNCLEAR_SPEECH_MESSAGE =
  "Maaf kijiye, mujhe aapki baat poori tarah samajh nahi aayi. Kya aap dobara bol sakte hain?";

export const WELCOME_MESSAGE =
  "Namaste! Aaj main aapki kya madad kar sakta hoon?";

export const CATEGORY_PROFILES: Record<
  UserCategory,
  {
    id: UserCategory;
    label: string;
    hindiLabel: string;
    description: string;
    primaryModule: "farmer" | "business" | "daily" | "yojana";
    quickPrompts: { label: string; prompt: string; lang: LanguageCode }[];
  }
> = {
  farmer: {
    id: "farmer",
    label: "Farmer",
    hindiLabel: "किसान साथी",
    description: "Weather forecasts, crop guidance, disease checks & mandi prices.",
    primaryModule: "farmer",
    quickPrompts: [
      {
        label: "Tomorrow's Weather (Gujarati)",
        prompt: "મને આવતીકાલનું હવામાન જણાવો.",
        lang: "gu",
      },
      {
        label: "Crop Yellow Spots",
        prompt: "Meri fasal mein peele daag aa rahe hain, kya karoon?",
        lang: "hi",
      },
      {
        label: "Wheat Mandi Price",
        prompt: "Rajkot mandi mein gehu ka bhav kya chal raha hai?",
        lang: "hi",
      },
    ],
  },
  shopkeeper: {
    id: "shopkeeper",
    label: "Shopkeeper",
    hindiLabel: "व्यापार साथी",
    description: "Voice sales logging, expenses, customer orders & daily profit reports.",
    primaryModule: "business",
    quickPrompts: [
      {
        label: "Record Today's Sale",
        prompt: "Aaj 2500 rupaye ki sale hui.",
        lang: "hi",
      },
      {
        label: "Add Shop Expense",
        prompt: "Aaj 650 rupaye bijli aur transport kharch hua.",
        lang: "hi",
      },
      {
        label: "New Customer Order",
        prompt: "Rameshbhai ke liye 5 kg chawal ka order likho.",
        lang: "gu",
      },
    ],
  },
  senior: {
    id: "senior",
    label: "Senior Citizen",
    hindiLabel: "वरिष्ठ नागरिक",
    description: "Gentle assistance, medicine reminders, pension schemes & simple answers.",
    primaryModule: "daily",
    quickPrompts: [
      {
        label: "Medicine Reminder",
        prompt: "Raat 8 baje BP ki dawai khane ka reminder lagao.",
        lang: "hi",
      },
      {
        label: "Health Scheme Info",
        prompt: "Mujhe senior citizen Ayushman Bharat yojana ke baare mein batayein.",
        lang: "hi",
      },
      {
        label: "Simple Digital Help",
        prompt: "UPI payment safely kaise check karte hain?",
        lang: "hi",
      },
    ],
  },
  citizen: {
    id: "citizen",
    label: "General Citizen",
    hindiLabel: "नागरिक साथी",
    description: "Government schemes, education, weather, tasks & everyday multilingual help.",
    primaryModule: "yojana",
    quickPrompts: [
      {
        label: "Mixed Language Weather",
        prompt: "Kal Ahmedabad mein weather kaisa rahega?",
        lang: "auto",
      },
      {
        label: "Explain Scheme in Gujarati",
        prompt: "Can you explain PM Mudra Yojana in Gujarati?",
        lang: "gu",
      },
      {
        label: "Daily Task List",
        prompt: "Kal subah bank jaana hai aur bijli bill bharna hai, task list mein add karo.",
        lang: "hi",
      },
    ],
  },
};

export function getLanguageOption(code: LanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}
