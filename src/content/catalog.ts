export const JOTFORM_APP_URL = "https://app.jotform.com/242156829331558";

export const jotformPages = {
  home: `${JOTFORM_APP_URL}/page/0`,
  trainerInfo: `${JOTFORM_APP_URL}/page/24`,
  createPost: `${JOTFORM_APP_URL}/page/53`,
  travelFunds: `${JOTFORM_APP_URL}/page/58`,
  calendar: `${JOTFORM_APP_URL}/page/39`,
  reports: `${JOTFORM_APP_URL}/page/30`,
  phoneBeneficiary: `${JOTFORM_APP_URL}/page/57`,
  statementOfFaith: `${JOTFORM_APP_URL}/page/52`,
  africaWebsite: `${JOTFORM_APP_URL}/page/37`,
  associatesContract: `${JOTFORM_APP_URL}/page/61`,
  faq: `${JOTFORM_APP_URL}/page/40`,
  contracts: `${JOTFORM_APP_URL}/page/67`,
  resources: `${JOTFORM_APP_URL}/page/173`,
} as const;

export const homeCards = [
  { title: "Submit Report", href: "/reports", jotformUrl: jotformPages.reports },
  { title: "Trainer's Details", href: "/trainer-form", jotformUrl: jotformPages.trainerInfo },
  { title: "Requests", href: "/travel-form", jotformUrl: jotformPages.travelFunds },
  { title: "Doctrinal Stand", href: "/faith-form", jotformUrl: jotformPages.statementOfFaith },
] as const;

export const nativeFormRoutes: Record<string, string> = {
  "trainer-info": "/trainer-form",
  "travel-funds": "/travel-form",
  "phone-beneficiary": "/beneficiary-form",
  calendar: "/calendar-form",
  "statement-of-faith": "/faith-form",
  menu: "/pages/menu",
};

export const resourceItems = [
  { title: "Tutorials / FAQ", subtitle: "How to download and use the GBTF App", href: "/pages/faq" },
  { title: "Contracts", subtitle: "Role agreements and yearly contracts", href: "/pages/contracts" },
  { title: "Statement of Faith", subtitle: "Official GBTF doctrinal stand", href: "/faith-form" },
  { title: "GBTF Calendar", subtitle: "Schedule and view GBTF events", href: "/calendar-form" },
  { title: "Africa Website", subtitle: "gbtfinafrica.com", href: "/pages/africa-website" },
  { title: "Create a post", subtitle: "Registered users on the Africa website", href: "/pages/create-post" },
  { title: "Associates Contract", subtitle: "GBTF Associate Contract form", href: "/contract-form?kind=ASSOCIATE_CONTRACT" },
  { title: "Phone Beneficiary Log", subtitle: "National Coordinator beneficiary records", href: "/beneficiary-form" },
  { title: "Trainer info", subtitle: "GBTF Trainers Details", href: "/trainer-form" },
  { title: "GBTF Payment Initiation Form", subtitle: "Record a payment and collect the signed receipt", href: "/payment-list" },
] as const;

export const reportRoles = [
  "Church Planter",
  "Trainer",
  "National Coordinator",
  "Regional Director",
  "Continent Director",
  "Other",
] as const;

export const continentalDivisions = [
  "East Africa",
  "West Africa",
  "Southern Africa",
  "Northern Africa",
  "Central Africa",
] as const;

export const reportQuarters = ["Q1", "Q2", "Q3", "Q4"] as const;

export const regionalAreas = ["East & Central Africa", "Southern Africa", "West Africa", "North Africa", "Other"] as const;

export const continentalAreas = ["Africa", "Other"] as const;

export const contractPages = [
  { title: "Africa Charitable Funds Administrator", jotformFormId: "263475397243062", kind: "AFRICA_CHARITABLE_FUNDS_ADMINISTRATOR" },
  { title: "Regional Coordinator Yearly Contract", jotformFormId: "263476130749059", kind: "REGIONAL_COORDINATOR_YEARLY" },
  { title: "Church Planter Yearly Contract", jotformFormId: "263475531574059", kind: "CHURCH_PLANTER_YEARLY" },
  { title: "IT Director/Assistants Yearly Contract", jotformFormId: "263475867794075", kind: "IT_DIRECTOR_YEARLY" },
  { title: "National Coordinator Yearly Contract", jotformFormId: "263476045802054", kind: "NATIONAL_COORDINATOR_YEARLY" },
  { title: "GBTF Associate Agreement", jotformFormId: "263475946559072", kind: "ASSOCIATE_AGREEMENT" },
  { title: "African GBTF Director Yearly Contract", jotformFormId: "263476121364052", kind: "AFRICAN_DIRECTOR_YEARLY" },
] as const;

export const preservedPages: Record<
  string,
  { title: string; summary: string; jotformUrl: string; externalUrl?: string }
> = {
  "trainer-info": {
    title: "GBTF Trainer info",
    summary: "Trainer details remain available while the native trainer profile is completed.",
    jotformUrl: jotformPages.trainerInfo,
  },
  "create-post": {
    title: "Create a post",
    summary: "Create a post is for registered users on the GBTF Africa website.",
    jotformUrl: jotformPages.createPost,
    externalUrl: "https://gbtfinafrica.com/create-a-post/",
  },
  "travel-funds": {
    title: "Trainers travel funds request form",
    summary: "Travel fund requests stay available during the native form rebuild.",
    jotformUrl: jotformPages.travelFunds,
  },
  calendar: {
    title: "GBTF Calendar",
    summary: "Event scheduling remains available during the native calendar rebuild.",
    jotformUrl: jotformPages.calendar,
  },
  reports: {
    title: "GBTF Reports",
    summary: "The original reporting form remains available until native reports are complete.",
    jotformUrl: jotformPages.reports,
  },
  "phone-beneficiary": {
    title: "GBTF Phone Beneficiary Log Form",
    summary: "National Coordinators can still log phone beneficiaries.",
    jotformUrl: jotformPages.phoneBeneficiary,
  },
  "statement-of-faith": {
    title: "GBTF Statement of Faith",
    summary: "The official Statement of Faith and acceptance form remain available.",
    jotformUrl: jotformPages.statementOfFaith,
  },
  "africa-website": {
    title: "Africa Website",
    summary: "Visit the GBTF in Africa website.",
    jotformUrl: jotformPages.africaWebsite,
    externalUrl: "https://gbtfinafrica.com",
  },
  "associates-contract": {
    title: "Associates Contract",
    summary: "The original Associate Contract form remains available.",
    jotformUrl: jotformPages.associatesContract,
  },
  faq: {
    title: "FAQ",
    summary: "Tutorials and the GBTF App how-to guide.",
    jotformUrl: jotformPages.faq,
  },
  contracts: {
    title: "Contracts",
    summary: "Select the agreement that corresponds to your GBTF role. Read the complete terms carefully before signing.",
    jotformUrl: jotformPages.contracts,
  },
  resources: {
    title: "Resources",
    summary: "Tutorials, contracts, and GBTF materials.",
    jotformUrl: jotformPages.resources,
  },
  menu: {
    title: "GBTF App",
    summary: "All current GBTF pages.",
    jotformUrl: jotformPages.home,
  },
};
