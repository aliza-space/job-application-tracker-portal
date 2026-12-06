import { Company } from '@/lib/types';

export const PRESET_COMPANY_PREFIX = 'preset:';
export const CUSTOM_COMPANY_OPTION = '__custom__';

export interface CompanyPreset {
  name: string;
  industry: string;
  location: string;
}

export const INDIA_PRODUCT_COMPANIES: CompanyPreset[] = [
  { name: 'Zoho', industry: 'Product-Based Tech (SaaS)', location: 'Chennai, India' },
  { name: 'Freshworks', industry: 'Product-Based Tech (SaaS)', location: 'Chennai, India' },
  { name: 'Flipkart', industry: 'Product-Based Tech (E-Commerce)', location: 'Bengaluru, India' },
  { name: 'Swiggy', industry: 'Product-Based Tech (Consumer)', location: 'Bengaluru, India' },
  { name: 'Zomato', industry: 'Product-Based Tech (Consumer)', location: 'Gurugram, India' },
  { name: 'Razorpay', industry: 'Product-Based Tech (FinTech)', location: 'Bengaluru, India' },
  { name: 'PhonePe', industry: 'Product-Based Tech (FinTech)', location: 'Bengaluru, India' },
  { name: 'CRED', industry: 'Product-Based Tech (FinTech)', location: 'Bengaluru, India' },
  { name: 'Zerodha', industry: 'Product-Based Tech (FinTech)', location: 'Bengaluru, India' },
  { name: 'Postman', industry: 'Product-Based Tech (Developer Tools)', location: 'Bengaluru, India' },
  { name: 'BrowserStack', industry: 'Product-Based Tech (Developer Tools)', location: 'Mumbai, India' },
  { name: 'Atlassian India', industry: 'Product-Based Tech (SaaS)', location: 'Bengaluru, India' },
  { name: 'Google India', industry: 'Product-Based Tech', location: 'Bengaluru / Hyderabad, India' },
  { name: 'Microsoft India', industry: 'Product-Based Tech', location: 'Hyderabad / Bengaluru, India' },
  { name: 'Amazon India', industry: 'Product-Based Tech', location: 'Bengaluru / Hyderabad, India' },
];

export const INDIA_SERVICE_COMPANIES: CompanyPreset[] = [
  { name: 'Tata Consultancy Services (TCS)', industry: 'IT Services & Consulting', location: 'Mumbai, India' },
  { name: 'Infosys', industry: 'IT Services & Consulting', location: 'Bengaluru, India' },
  { name: 'Wipro', industry: 'IT Services & Consulting', location: 'Bengaluru, India' },
  { name: 'HCLTech', industry: 'IT Services & Consulting', location: 'Noida, India' },
  { name: 'Tech Mahindra', industry: 'IT Services & Consulting', location: 'Pune, India' },
  { name: 'Cognizant', industry: 'IT Services & Consulting', location: 'Chennai, India' },
  { name: 'Accenture India', industry: 'IT Services & Consulting', location: 'Bengaluru, India' },
  { name: 'Capgemini India', industry: 'IT Services & Consulting', location: 'Mumbai, India' },
  { name: 'LTIMindtree', industry: 'IT Services & Consulting', location: 'Mumbai, India' },
  { name: 'Persistent Systems', industry: 'IT Services & Consulting', location: 'Pune, India' },
  { name: 'Mphasis', industry: 'IT Services & Consulting', location: 'Bengaluru, India' },
];

const ALL_COMPANY_PRESETS = [...INDIA_PRODUCT_COMPANIES, ...INDIA_SERVICE_COMPANIES];

export function filterUncreatedPresets(
  presets: CompanyPreset[],
  savedCompanies: Company[],
): CompanyPreset[] {
  const existingNames = new Set(savedCompanies.map((c) => c.name.trim().toLowerCase()));
  return presets.filter((preset) => !existingNames.has(preset.name.trim().toLowerCase()));
}

export interface ResolveCompanyInput {
  selection?: string;
  customName?: string;
  savedCompanies: Company[];
  createCompany: (payload: {
    name: string;
    industry?: string;
    location?: string;
  }) => Promise<Company>;
}

/**
 * Resolves a dropdown selection (saved company ID, Indian preset value, or manual custom name)
 * into a persisted Company ID, creating the Company record when needed.
 */
export async function resolveSelectedCompanyId({
  selection,
  customName,
  savedCompanies,
  createCompany,
}: ResolveCompanyInput): Promise<string | undefined> {
  if (!selection) {
    return undefined;
  }

  if (selection === CUSTOM_COMPANY_OPTION) {
    const trimmed = customName?.trim() ?? '';
    if (!trimmed) {
      throw new Error('Please enter a company name.');
    }
    const existing = savedCompanies.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      return existing.id;
    }
    const created = await createCompany({ name: trimmed });
    return created.id;
  }

  if (selection.startsWith(PRESET_COMPANY_PREFIX)) {
    const presetName = selection.slice(PRESET_COMPANY_PREFIX.length).trim();
    const existing = savedCompanies.find(
      (c) => c.name.trim().toLowerCase() === presetName.toLowerCase(),
    );
    if (existing) {
      return existing.id;
    }
    const preset = ALL_COMPANY_PRESETS.find(
      (item) => item.name.trim().toLowerCase() === presetName.toLowerCase(),
    );
    const created = await createCompany(
      preset
        ? { name: preset.name, industry: preset.industry, location: preset.location }
        : { name: presetName, location: 'India' },
    );
    return created.id;
  }

  return selection;
}
