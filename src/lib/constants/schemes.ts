import { GovScheme } from "@/types";

/**
 * Verified official Indian government schemes reference data.
 * All official links point strictly to official .gov.in / .nic.in portals.
 */
export const OFFICIAL_SCHEMES: GovScheme[] = [
  {
    id: "pm-kisan",
    name: "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)",
    shortName: "PM-KISAN",
    ministry: "Ministry of Agriculture & Farmers Welfare",
    category: "farmer",
    summary:
      "Provides Rs. 6,000 per year income support in three equal installments of Rs. 2,000 directly into the bank accounts of eligible landholding farmer families.",
    eligibility: [
      "Cultivable landholding farmer families (subject to state land records).",
      "Valid Aadhaar card linked with bank account and e-KYC completed.",
      "Excludes institutional landholders and specified higher-income/taxpayer categories.",
    ],
    documents: [
      "Aadhaar Card",
      "Land ownership / RoR (7/12 extract or Khasra-Khatauni) records",
      "Bank Passbook (Aadhaar-seeded DBT account)",
      "Active Mobile Number for e-KYC OTP",
    ],
    applicationSteps: [
      "Visit the official portal pmkisan.gov.in or nearest Common Service Centre (CSC).",
      "Select 'New Farmer Registration' and enter Aadhaar number and state.",
      "Verify land record details and bank IFSC/account information.",
      "Complete mandatory e-KYC via Aadhaar OTP or biometric authentication at CSC.",
    ],
    officialUrl: "https://pmkisan.gov.in/",
    helpline: "155261 / 011-24300606",
    verifiedSource: "pmkisan.gov.in (Official Government Portal)",
    lastVerifiedNote: "Verify current installment status and state-specific rules directly on pmkisan.gov.in.",
  },
  {
    id: "pm-jay",
    name: "Ayushman Bharat – Pradhan Mantri Jan Arogya Yojana (AB-PMJAY)",
    shortName: "Ayushman Bharat (PM-JAY)",
    ministry: "Ministry of Health & Family Welfare / National Health Authority",
    category: "health",
    summary:
      "Health assurance cover of up to Rs. 5 lakh per family per year for secondary and tertiary hospitalization across empanelled public and private hospitals. Senior citizens aged 70+ are also covered under the Vaya Vandana extension.",
    eligibility: [
      "Families identified under SECC 2011 deprivation/occupational criteria or state health schemes.",
      "Senior citizens aged 70 years and above are eligible for Ayushman Vaya Vandana Card regardless of income.",
      "Verify eligibility online via 'Am I Eligible' portal or Ayushman App.",
    ],
    documents: [
      "Aadhaar Card",
      "Ration Card / Family ID (PM-JAY family verification)",
      "Active Mobile Number",
    ],
    applicationSteps: [
      "Visit beneficiary.nha.gov.in or open the official Ayushman App.",
      "Log in with mobile OTP and search eligibility by Aadhaar, Ration Card, or Name.",
      "Complete Aadhaar e-KYC to download your Ayushman Card.",
      "Carry the card to any empanelled hospital for cashless treatment.",
    ],
    officialUrl: "https://pmjay.gov.in/",
    helpline: "14555",
    verifiedSource: "pmjay.gov.in & beneficiary.nha.gov.in",
    lastVerifiedNote: "Hospital empanelment list and state co-branded rules are updated on pmjay.gov.in.",
  },
  {
    id: "pm-mudra",
    name: "Pradhan Mantri Mudra Yojana (PMMY)",
    shortName: "PM Mudra Loan",
    ministry: "Ministry of Finance / Department of Financial Services",
    category: "business",
    summary:
      "Collateral-free institutional credit for micro and small non-farm enterprises (shopkeepers, traders, artisans, service providers) across Shishu, Kishor, Tarun, and Tarun Plus tiers.",
    eligibility: [
      "Any Indian citizen with a viable non-farm income-generating business plan (manufacturing, trading, services, shopkeeping).",
      "No existing default with any bank or financial institution.",
    ],
    documents: [
      "Aadhaar Card & PAN Card",
      "Business proof / Shop registration / Local license",
      "6 months bank statement & quotation for equipment/stock",
      "Passport-size photographs",
    ],
    applicationSteps: [
      "Visit JanSamarth portal (jansamarth.in) or udyamimitra.in, or approach a nearby Public/Private Sector Bank or NBFC.",
      "Select the Mudra loan category (Shishu up to Rs. 50,000; Kishor Rs. 50,000–5 lakh; Tarun above Rs. 5 lakh).",
      "Submit KYC and business projection documents for bank appraisal.",
    ],
    officialUrl: "https://www.mudra.org.in/",
    helpline: "1800-180-1111 / 1800-11-0001",
    verifiedSource: "mudra.org.in & jansamarth.in",
    lastVerifiedNote: "Interest rates and tier limits depend on bank assessment; check mudra.org.in.",
  },
  {
    id: "pmfby",
    name: "Pradhan Mantri Fasal Bima Yojana (PMFBY)",
    shortName: "PM Fasal Bima",
    ministry: "Ministry of Agriculture & Farmers Welfare",
    category: "farmer",
    summary:
      "Crop insurance scheme protecting farmers against non-preventable natural risks from pre-sowing to post-harvest stages at low subsidized farmer premium rates.",
    eligibility: [
      "All farmers including sharecroppers and tenant farmers growing notified crops in notified areas.",
      "Enrollment must occur before seasonal cut-off dates (Kharif / Rabi).",
    ],
    documents: [
      "Aadhaar Card",
      "Land records (RoR / Tenancy agreement)",
      "Bank account details",
      "Sowing certificate / Crop details",
    ],
    applicationSteps: [
      "Visit pmfby.gov.in, your cooperative/commercial bank, or nearest CSC before the seasonal deadline.",
      "Enter land survey numbers, crop name, and insured area.",
      "Pay the subsidized farmer share of premium and save the receipt/policy number.",
    ],
    officialUrl: "https://pmfby.gov.in/",
    helpline: "14447",
    verifiedSource: "pmfby.gov.in",
    lastVerifiedNote: "Notified crops and enrollment cut-off dates vary by district and season.",
  },
  {
    id: "apy",
    name: "Atal Pension Yojana (APY) & Senior Citizen Support",
    shortName: "Atal Pension Yojana",
    ministry: "Ministry of Finance / PFRDA",
    category: "senior",
    summary:
      "Guaranteed minimum monthly pension scheme (Rs. 1,000 to Rs. 5,000 per month from age 60) primarily aimed at workers in the unorganized sector.",
    eligibility: [
      "Indian citizens aged between 18 and 40 years with a savings bank account.",
      "Not an income-tax payer (under revised eligibility criteria effective Oct 2022).",
    ],
    documents: [
      "Savings Bank Account / Post Office Account",
      "Aadhaar Card",
      "Active Mobile Number",
    ],
    applicationSteps: [
      "Visit your bank branch or use net banking / e-APY portal via npstrust.org.in.",
      "Choose desired monthly pension slab (Rs. 1,000 to Rs. 5,000) and nominee details.",
      "Enable auto-debit for monthly/quarterly/half-yearly contribution.",
    ],
    officialUrl: "https://www.npscra.nsdl.co.in/scheme-details.php",
    helpline: "1800-110-069",
    verifiedSource: "pfrda.org.in / npscra.nsdl.co.in",
    lastVerifiedNote: "For existing senior citizens above 60, check state Old Age Pension (IGNOAPS) via nsap.nic.in.",
  },
  {
    id: "pmay",
    name: "Pradhan Mantri Awas Yojana (PMAY – Urban & Gramin)",
    shortName: "PM Awas Yojana",
    ministry: "Ministry of Housing & Urban Affairs / Ministry of Rural Development",
    category: "housing",
    summary:
      "Provides financial assistance and interest subsidy support to eligible economically weaker and low-income families for building or owning a pucca house.",
    eligibility: [
      "Family should not own a pucca house anywhere in India.",
      "Income and SECC/beneficiary list criteria differ between PMAY-Urban and PMAY-Gramin.",
    ],
    documents: [
      "Aadhaar Card",
      "Income Certificate & Bank Account Details",
      "Affidavit confirming no pucca house ownership",
    ],
    applicationSteps: [
      "Check PMAY-Urban on pmaymis.gov.in or PMAY-Gramin on pmayg.nic.in.",
      "Apply online or through local Gram Panchayat / Urban Local Body / CSC.",
    ],
    officialUrl: "https://pmaymis.gov.in/",
    helpline: "1800-11-6446 (Gramin) / 1800-11-3377 (Urban)",
    verifiedSource: "pmaymis.gov.in & pmayg.nic.in",
    lastVerifiedNote: "Verify current application window with your local municipal body or Gram Panchayat.",
  },
  {
    id: "eshram",
    name: "e-Shram Portal – National Database for Unorganised Workers",
    shortName: "e-Shram Card",
    ministry: "Ministry of Labour & Employment",
    category: "citizen" as unknown as GovScheme["category"],
    summary:
      "Provides unorganised workers (daily wage earners, street vendors, shop helpers, agricultural workers) with a Universal Account Number (UAN) and easier access to social security schemes.",
    eligibility: [
      "Unorganised sector worker aged 16–59 years.",
      "Not a member of EPFO or ESIC.",
    ],
    documents: [
      "Aadhaar Card",
      "Aadhaar-linked Mobile Number",
      "Bank Account Details (IFSC & Account No.)",
    ],
    applicationSteps: [
      "Visit eshram.gov.in or nearest CSC.",
      "Click 'Register on e-Shram' and verify Aadhaar OTP.",
      "Fill occupation, skills, and bank details to download your e-Shram UAN card.",
    ],
    officialUrl: "https://eshram.gov.in/",
    helpline: "14434",
    verifiedSource: "eshram.gov.in",
    lastVerifiedNote: "Registration is completely free on eshram.gov.in.",
  },
];
