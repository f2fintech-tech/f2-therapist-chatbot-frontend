export const CREDIT_OPS_ONLY_ERROR = "Only Credit and Ops team user can fetch CIBIL.";

export function isCreditOpsDepartment(department?: string | null): boolean {
  const dept = (department || "").trim().toLowerCase();
  return ["credit & operations", "credit and operations", "credit", "operations", "ops"].includes(dept);
}

export function formatCibilAccessDeniedMessage(allowedDepartments?: string[]): string {
  if (!allowedDepartments || allowedDepartments.length === 0) {
    return "CIBIL fetching is currently restricted by Super Admin.";
  }
  if (allowedDepartments.length === 1 && isCreditOpsDepartment(allowedDepartments[0])) {
    return CREDIT_OPS_ONLY_ERROR;
  }
  return `Only ${allowedDepartments.join(", ")} team user can fetch CIBIL.`;
}

export function formatFetchedByDisplay(fetchedBy?: string | null): string {
  const raw = (fetchedBy || "").trim();
  if (!raw || raw.toLowerCase() === "client" || raw.toLowerCase() === "user lead") {
    return "User (Lead)";
  }
  if (raw.toLowerCase() === "admin") {
    return "System Admin";
  }
  if (raw.includes("(") && raw.includes(")")) {
    return raw.split(" (")[0].replace(/\s+/g, " ").trim();
  }
  return raw;
}

export function isExemptRole(email?: string, name?: string): boolean {
  const cleanEmail = (email || "").toLowerCase().trim();

  // Admin Check (Strict admin emails only)
  if (
    cleanEmail === "admin@finheal.com" ||
    cleanEmail === "admin@f2finheal.com" ||
    cleanEmail.startsWith("admin@")
  ) {
    return true;
  }

  // Manager & Advisor Check (Strict F2- ID prefix or explicit leadership email addresses)
  if (cleanEmail.startsWith("f2-")) {
    return true;
  }

  const leadershipEmails = ["ceo@finheal.com", "cto@finheal.com", "cfo@finheal.com", "coo@finheal.com", "director@finheal.com"];
  if (leadershipEmails.includes(cleanEmail)) {
    return true;
  }

  return false;
}

export function parseUtcDateString(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const normalized = trimmed.endsWith("Z") || trimmed.includes("+") ? trimmed : `${trimmed}Z`;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? new Date(trimmed) : d;
}

export function formatFetchedDateTime(dateStr?: string): string {
  const d = parseUtcDateString(dateStr);
  if (!d || isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function isReportFresh(fetchedAtStr?: string): boolean {
  if (!fetchedAtStr) return false;
  try {
    const fetchedAt = parseUtcDateString(fetchedAtStr);
    if (!fetchedAt || isNaN(fetchedAt.getTime())) return false;
    const diffTime = Math.abs(new Date().getTime() - fetchedAt.getTime());
    const diffDays = diffTime / (1000 * 60 * 60 * 24);
    return diffDays < 30;
  } catch (e) {
    return false;
  }
}

export function getNextAvailableFetchDate(fetchedAtStr?: string): string {
  if (!fetchedAtStr) return "";
  try {
    const date = parseUtcDateString(fetchedAtStr);
    if (!date || isNaN(date.getTime())) return "";
    date.setDate(date.getDate() + 30);
    return date.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
  } catch (e) {
    return "";
  }
}

const inlinedUrls = new Set<string>();

export async function inlineCrossOriginStylesheets(): Promise<void> {
  if (typeof window === "undefined") return;
  const sheets = Array.from(document.styleSheets);
  for (const sheet of sheets) {
    if (!sheet.href || inlinedUrls.has(sheet.href)) continue;
    try {
      // Test if rules are accessible
      const _ = sheet.cssRules;
    } catch (e) {
      try {
        const res = await fetch(sheet.href);
        if (res.ok) {
          const cssText = await res.text();
          const styleEl = document.createElement("style");
          styleEl.textContent = cssText;
          document.head.appendChild(styleEl);
          inlinedUrls.add(sheet.href);
        }
      } catch (fetchErr) {
        console.warn("Failed to fetch and inline cross-origin stylesheet:", sheet.href, fetchErr);
      }
    }
  }
}
