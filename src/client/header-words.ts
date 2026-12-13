// Word lists the resume header rules check against. Matching is case-insensitive

export const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD",
  "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];

// What may follow the comma in "City, Region": a US state, Canadian province or country, by code or name
export const REGION_NAMES = [
  ...US_STATE_CODES,
  "D.C.", "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "Florida", "Georgia",
  "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts",
  "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
  "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island",
  "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia",
  "Wisconsin", "Wyoming", "Puerto Rico", "Guam",
  "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT", "Alberta", "British Columbia", "Manitoba",
  "New Brunswick", "Newfoundland and Labrador", "Nova Scotia", "Ontario", "Prince Edward Island", "Quebec", "Québec",
  "Saskatchewan", "Yukon",
  "USA", "US", "U.S.", "U.S.A.", "United States", "United States of America", "UK", "U.K.", "United Kingdom", "UAE",
  "England", "Scotland", "Wales", "Northern Ireland", "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Argentina",
  "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium",
  "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brasil", "Brunei", "Bulgaria",
  "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada", "Chad", "Chile", "China", "Colombia", "Congo", "Costa Rica",
  "Croatia", "Cuba", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Dominican Republic", "Ecuador", "Egypt",
  "El Salvador", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon", "Gambia", "Germany", "Deutschland",
  "Ghana", "Greece", "Guatemala", "Guinea", "Guyana", "Haiti", "Honduras", "Hong Kong", "Hungary", "Iceland", "India",
  "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Korea",
  "South Korea", "Kosovo", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya",
  "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Mauritania",
  "Mauritius", "Mexico", "México", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar",
  "Namibia", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Macedonia", "Norway", "Oman",
  "Pakistan", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania",
  "Russia", "Rwanda", "Saudi Arabia", "Senegal", "Serbia", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Somalia",
  "South Africa", "Spain", "España", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan",
  "Tajikistan", "Tanzania", "Thailand", "Togo", "Trinidad and Tobago", "Tunisia", "Turkey", "Türkiye", "Turkmenistan",
  "Uganda", "Ukraine", "United Arab Emirates", "Uruguay", "Uzbekistan", "Venezuela", "Vietnam", "Viet Nam", "Yemen",
  "Zambia", "Zimbabwe",
];

// Endings a bare personal site may have. "js" is left out on purpose, so "Node.js" is never a site.
// "test" is reserved for examples, which the tests use
export const SITE_ENDINGS = [
  "com", "net", "org", "dev", "io", "me", "co", "app", "ai", "info", "tech", "xyz", "site", "online", "page", "blog", "design",
  "studio", "codes", "art", "photo", "ly", "pro", "cloud", "cc", "to", "us", "uk", "ca", "au", "de", "nl", "ch", "eu", "fr",
  "ie", "in", "nz", "se", "test",
];

// Tool names that look like sites
export const TOOL_NAMES_LIKE_SITES = ["asp.net", "vb.net", "ado.net", "socket.io"];

// Words that never appear in a person's name but often start a resume: section headings and job titles
export const NON_NAME_WORDS = [
  "summary", "profile", "objective", "experience", "education", "skills", "employment", "history", "professional", "career",
  "qualifications", "certifications", "projects", "references", "overview", "highlights", "achievements", "competencies",
  "expertise", "contact", "work", "engineer", "developer", "manager", "nurse", "analyst", "designer", "consultant", "director",
  "specialist", "assistant", "coordinator", "administrator", "technician", "officer", "intern", "scientist", "architect",
  "accountant", "teacher", "representative", "supervisor", "executive", "associate", "programmer", "practitioner",
  "therapist", "pharmacist", "physician", "paralegal", "attorney", "recruiter", "senior", "junior", "medicine", "medical",
  "registered", "sales", "marketing", "regional", "staff",
];

// Credentials and suffixes written after a name. Taken for the last name, each would be hidden everywhere in the body.
// Two-letter ones that are also surnames, such as MA or DO, are left out
export const NAME_SUFFIXES = [
  "MBA", "PhD", "Ph.D", "CPA", "CFA", "RN", "BSN", "MSN", "LPN", "LVN", "CNA", "NP", "APRN", "FNP", "PMP", "CSM", "MD", "M.D",
  "DDS", "DVM", "JD", "J.D", "Esq", "PE", "CISSP", "MPH", "MSW", "LCSW", "EdD", "Jr", "Sr", "II", "III", "IV",
];
