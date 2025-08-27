import { mkdir, writeFile } from "fs/promises";
import { join } from "path";

import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_RESEARCH_URL!,
  process.env.NEXT_PUBLIC_RESEARCH_ANON_KEY!,
);

type Row = {
  id: string;
  sources: any | null; // jsonb | stringified json
  created_at: string; // ISO timestamptz from Postgres
  provider: string;
  categories: string; // Added categories field
};

type DomainData = {
  domain: string;
  occurrence: number;
};

type ProviderData = {
  [provider: string]: DomainData[];
};

type CategoryData = {
  [category: string]: ProviderData;
};

const BATCH = 1000;
const OUT_DIR = "out";
const TOP_SITES_LIMIT = 25; // Number of top sites to keep separate

function normalizeDomain(u: string): string | null {
  try {
    const url = new URL(u);
    let hostname = url.hostname.toLowerCase();

    // Remove common prefixes
    hostname = hostname.replace(/^(www|m|amp|mobile)\./, "");

    // Special cases for known domains that should be normalized to main domain
    const specialCases = {
      // Google domains
      google: (h: string) => {
        const googleMatch = h.match(/([a-z]*\.)?google\.([a-z]+)/);
        return googleMatch ? `google.${googleMatch[2]}` : null;
      },

      // Wikipedia domains
      wikipedia: (h: string) => {
        const wikiMatch = h.match(/([a-z]*\.)?wikipedia\.org/);
        return wikiMatch ? "wikipedia.org" : null;
      },

      // NIH/NCBI domains
      nih: (h: string) => {
        if (h.includes(".nih.gov")) return "nih.gov";
        return null;
      },

      // YouTube domains
      youtube: (h: string) => {
        const youtubeMatch = h.match(/([a-z]*\.)?youtube\.com/);
        return youtubeMatch ? "youtube.com" : null;
      },

      // GitHub domains
      github: (h: string) => {
        const githubMatch = h.match(/([a-z]*\.)?github\.(com|io)/);
        return githubMatch ? `github.${githubMatch[2]}` : null;
      },

      // Stack Overflow domains
      stackoverflow: (h: string) => {
        const stackMatch = h.match(/([a-z]*\.)?stackoverflow\.com/);
        return stackMatch ? "stackoverflow.com" : null;
      },

      // Reddit domains
      reddit: (h: string) => {
        const redditMatch = h.match(/([a-z]*\.)?reddit\.com/);
        return redditMatch ? "reddit.com" : null;
      },

      // Medium domains
      medium: (h: string) => {
        const mediumMatch = h.match(/([a-z]*\.)?medium\.com/);
        return mediumMatch ? "medium.com" : null;
      },
    };

    // Check for special cases
    for (const [key, handler] of Object.entries(specialCases)) {
      if (hostname.includes(key)) {
        const result = handler(hostname);
        if (result) return result;
      }
    }

    // General subdomain handling
    const parts = hostname.split(".");
    if (parts.length > 2) {
      const tld = parts[parts.length - 1];
      const domain = parts[parts.length - 2];
      if (!tld || !domain) {
        return null;
      }

      // Handle compound TLDs like co.uk, com.au, gov.uk, etc.
      const compoundTlds = [
        "co",
        "com",
        "org",
        "net",
        "gov",
        "edu",
        "ac",
        "mil",
      ];
      if (
        parts.length > 2 &&
        compoundTlds.includes(domain) &&
        tld.length === 2
      ) {
        return `${parts[parts.length - 3]}.${domain}.${tld}`;
      }

      // For other cases, keep only main domain.tld
      return `${domain}.${tld}`;
    }

    return hostname;
  } catch {
    return null;
  }
}

function extractDomainFromTitle(title: string): string | null {
  if (!title) return null;

  const titleLower = title.toLowerCase().trim();

  // If title is already a domain-like string
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(titleLower)) {
    return normalizeDomain(`https://${titleLower}`);
  }

  // Extract domain from patterns like "From wikipedia.org" or "Source: nasa.gov"
  const domainMatch = titleLower.match(/\b([a-z0-9.-]+\.[a-z]{2,})\b/);
  if (domainMatch) {
    return normalizeDomain(`https://${domainMatch[1]}`);
  }

  return null;
}

function parseSources(sources: any): { url?: string; title?: string }[] {
  if (!sources) return [];
  if (Array.isArray(sources)) return sources;
  if (typeof sources === "object") return [sources];
  if (typeof sources === "string") {
    try {
      const parsed = JSON.parse(sources);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  }
  return [];
}

// New function to process domains and create top 10 + others structure
function processDomainsWithTop10(domains: DomainData[]): DomainData[] {
  if (domains.length <= TOP_SITES_LIMIT) {
    // If we have 10 or fewer domains, return as is
    return domains;
  }

  // Get top 10 domains
  const top10 = domains.slice(0, TOP_SITES_LIMIT);

  // Calculate total occurrence for remaining domains
  const othersCount = domains
    .slice(TOP_SITES_LIMIT)
    .reduce((sum, domain) => sum + domain.occurrence, 0);

  // Create the final array with top 10 + others
  const result = [...top10];

  if (othersCount > 0) {
    result.push({
      domain: "others",
      occurrence: othersCount,
    });
  }

  return result;
}

async function processCategoryData(category: string): Promise<ProviderData> {
  console.log(`Processing category: ${category}`);

  const providerDomainCounts = new Map<string, Map<string, number>>();
  let from = 0;

  for (;;) {
    const to = from + BATCH - 1;
    const { data, error } = await supabase
      .from("research_results")
      .select("id,sources,created_at,provider,categories")
      .eq("categories", category)
      .order("created_at", { ascending: true })
      .range(from, to);

    if (error) {
      console.error("Query error:", error.message);
      throw error;
    }

    const rows: Row[] = data ?? [];
    if (rows.length === 0) break;

    for (const r of rows) {
      const provider = r.provider?.toLowerCase() || "unknown";
      const isGoogle = provider === "google";

      if (!providerDomainCounts.has(provider)) {
        providerDomainCounts.set(provider, new Map<string, number>());
      }

      const domainCounts = providerDomainCounts.get(provider)!;

      // Process sources
      for (const s of parseSources(r.sources)) {
        let domain: string | null = null;

        if (isGoogle) {
          // For Google provider, extract domain from title
          domain = extractDomainFromTitle(s?.title || "");
        } else {
          // For other providers, extract domain from URL
          if (s?.url) {
            domain = normalizeDomain(s.url);
          }
        }

        if (!domain) continue;

        domainCounts.set(domain, (domainCounts.get(domain) ?? 0) + 1);
      }
    }

    if (rows.length < BATCH) break;
    from += BATCH;
  }

  // Convert to the desired format with top 10 + others processing
  const providerData: ProviderData = {};

  for (const [provider, domainCounts] of providerDomainCounts.entries()) {
    const sortedDomains = Array.from(domainCounts.entries())
      .map(([domain, occurrence]) => ({ domain, occurrence }))
      .sort((a, b) => b.occurrence - a.occurrence);

    // Apply top 10 + others logic
    providerData[provider] = processDomainsWithTop10(sortedDomains);
  }

  return providerData;
}

export async function processAndStoreByCategories(
  categories: string[],
): Promise<void> {
  console.log(
    "Starting category-based processing with top 10 + others logic...",
  );
  await mkdir(OUT_DIR, { recursive: true });

  const categoryData: CategoryData = {};

  for (const category of categories) {
    try {
      const providerData = await processCategoryData(category);
      categoryData[category] = providerData;

      console.log(`Completed processing for category: ${category}`);

      // Optional: Save individual category files for debugging
      await writeFile(
        join(
          OUT_DIR,
          `category_${category.replace(/[^a-zA-Z0-9]/g, "_")}.json`,
        ),
        JSON.stringify(providerData, null, 2),
        "utf8",
      );
    } catch (error) {
      console.error(`Error processing category ${category}:`, error);
    }
  }

  // Save the complete data structure
  await writeFile(
    join(OUT_DIR, "categories_sources.json"),
    JSON.stringify(categoryData, null, 2),
    "utf8",
  );

  console.log(`Processed ${categories.length} categories`);
  console.log(`Results saved to ${join(OUT_DIR, "categories_sources.json")}`);
  console.log(
    `Each provider shows top ${TOP_SITES_LIMIT} sites + others (if applicable)`,
  );
}

// Usage example:
export async function calculateSites() {
  // You'll provide this array later
  const categories = [
    "climate-env",
    "medical-health",
    "ai-ethics",
    "physics-astro",
    "chemistry-materials",
    "psychology-behavioral",
    "political-science-policy",
    "socio-demographics",
    "economics-market",
    "historical-analysis",
    "philosophy-ethics",
    "literature-culture",
    "linguistics-language",
    "legal-case-law",
    "education-pedagogy",
    "business-management",
    "engineering-technology",
    "biomedical-ethics",
    "privacy-tech-policy",
    "global-development-intl-relations",
  ];
  await processAndStoreByCategories(categories);
}

// Helper function to get available categories from the database
export async function getAvailableCategories(): Promise<string[]> {
  const { data, error } = await supabase
    .from("research_results")
    .select("categories")
    .not("categories", "is", null);

  if (error) {
    console.error("Error fetching categories:", error.message);
    return [];
  }

  const uniqueCategories = [...new Set(data.map((row) => row.categories))];
  return uniqueCategories.filter(Boolean);
}
