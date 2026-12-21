import { getStoredAuthSession } from "../utils/authSession";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";
const API_KEY = import.meta.env.VITE_API_KEY || "";

function getHeaders(userId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (API_KEY) {
    headers["Authorization"] = `Bearer ${API_KEY}`;
  }
  const session = getStoredAuthSession();
  const activeUserId = session?.userId || userId;
  if (activeUserId) {
    headers["X-Requester-ID"] = activeUserId;
  }
  return headers;
}

export function getBureauPdfDownloadUrl(pdfUrl?: string, fileName?: string): string {
  if (!pdfUrl) return "#";
  const encodedUrl = encodeURIComponent(pdfUrl);
  const encodedFileName = encodeURIComponent(fileName || "credit_report.pdf");
  return `${API_BASE_URL}/cibil/proxy-pdf?url=${encodedUrl}&filename=${encodedFileName}`;
}

export async function downloadBureauPdf(pdfUrl?: string, fileName?: string, e?: any): Promise<void> {
  if (e && typeof e.preventDefault === "function") {
    e.preventDefault();
  }
  if (!pdfUrl) return;
  const proxyUrl = getBureauPdfDownloadUrl(pdfUrl, fileName || "credit_report.pdf");
  try {
    const resp = await fetch(proxyUrl);
    if (!resp.ok) {
      window.open(proxyUrl, "_blank");
      return;
    }
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName || "credit_report.pdf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  } catch (err) {
    window.open(proxyUrl, "_blank");
  }
}

export interface CibilReportMetric {
  payment_on_time_pct: number;
  credit_utilization_pct: number;
  credit_history_age_years: number;
  enquiries_l6m: number;
  enquiries_l3m: number;
  secured_loans_count: number;
  unsecured_loans_count: number;
  write_offs: number;
  defaults: number;
}

export interface CibilAccount {
  lender: string;
  type: string;
  sanctioned_amount: number;
  outstanding_balance: number;
  payment_status: string;
  open_date: string;
  is_active: boolean;
  ownership?: string;
  tenure_months?: number;
  end_date?: string;
  past_due_amount?: number;
  account_number?: string;
  amount_past_due?: number;
  payment_history_profile?: string;
  date_reported?: string;
}

export interface CibilReport {
  id?: string;
  score: number;
  band: string;
  pan: string;
  name: string;
  phone: string;
  metrics: CibilReportMetric;
  accounts: CibilAccount[];
  tips: string[];
  pdf_url?: string;
  fetched_at: string;
  bsa_analysis?: any;
  bureau?: string;
  date_of_birth?: string;
  age?: number | string;
  gender?: string;
  address?: string;
  email?: string;
  report_number?: string;
  report_date?: string;
  report_time?: string;
  control_version?: string;
  raw_bureau_json?: any;
  _raw_bureau_json?: any;
  already_fetched?: boolean;
  fetched_by?: string;
  next_available_at?: string;
}

export async function fetchCibilReport(
  userId: string,
  name: string,
  phone: string,
  pan?: string,
  bureau: "cibil" | "experian" | "company_cibil" | "company_experian" = "cibil",
  reportType: "individual" | "company" = "individual",
  fetchedForEmployeeId?: string
): Promise<CibilReport> {
  const response = await fetch(`${API_BASE_URL}/cibil/fetch`, {
    method: "POST",
    headers: getHeaders(userId),
    body: JSON.stringify({
      user_id: userId,
      name,
      phone,
      pan: pan || "",
      bureau,
      report_type: reportType,
      fetched_for_employee_id: fetchedForEmployeeId,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let errMsg = "Failed to fetch CIBIL report";
    if (errorData.detail) {
      if (typeof errorData.detail === "object" && errorData.detail !== null) {
        errMsg = errorData.detail.message || JSON.stringify(errorData.detail);
      } else {
        errMsg = errorData.detail;
      }
    }
    throw new Error(errMsg);
  }

  return response.json() as Promise<CibilReport>;
}

export async function getStoredCibilReport(userId: string): Promise<CibilReport> {
  const response = await fetch(`${API_BASE_URL}/cibil/report/${userId}`, {
    method: "GET",
    headers: getHeaders(userId),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let errMsg = "No stored CIBIL report found";
    if (errorData.detail) {
      if (typeof errorData.detail === "object" && errorData.detail !== null) {
        errMsg = errorData.detail.message || JSON.stringify(errorData.detail);
      } else {
        errMsg = errorData.detail;
      }
    }
    throw new Error(errMsg);
  }

  return response.json() as Promise<CibilReport>;
}

export async function checkAdvisorCibilLimit(advisorId?: string): Promise<{
  advisor_id: string;
  fetch_count: number;
  monthly_count: number;
  effective_limit: number;
  base_limit: number;
  is_unlimited: boolean;
  remaining: number | null;
  limit_reached: boolean;
  trigger_warning: boolean;
  message: string;
}> {
  const cleanId = (advisorId || "").trim();
  const targetPath = cleanId ? `cibil/advisor-limit-check/${encodeURIComponent(cleanId)}` : "cibil/advisor-limit-check/current";
  const response = await fetch(`${API_BASE_URL}/${targetPath}`, {
    method: "GET",
    headers: getHeaders(cleanId),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let errMsg = "Failed to check advisor fetch limit";
    if (errorData.detail) {
      errMsg = typeof errorData.detail === "object" ? (errorData.detail.message || JSON.stringify(errorData.detail)) : errorData.detail;
    }
    throw new Error(errMsg);
  }

  return response.json();
}

export async function getCibilFetchAccessRoles(): Promise<{
  allowed_departments: string[];
  available_departments: string[];
}> {
  const response = await fetch(`${API_BASE_URL}/cibil/fetch-access-roles`, {
    method: "GET",
    headers: getHeaders(),
  });
  if (!response.ok) {
    throw new Error("Failed to load CIBIL fetch access roles");
  }
  return response.json();
}

export async function updateCibilFetchAccessRoles(
  allowedDepartments: string[],
  requesterId?: string
): Promise<{ allowed_departments: string[]; updated_advisors: number }> {
  const response = await fetch(`${API_BASE_URL}/cibil/fetch-access-roles`, {
    method: "PUT",
    headers: getHeaders(requesterId),
    body: JSON.stringify({ allowed_departments: allowedDepartments }),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "Failed to update CIBIL fetch role access");
  }
  return response.json();
}

export interface CibilApiLogItem {
  id: string;
  report_id?: string | null;
  bureau: string;
  report_type: string;
  pan?: string | null;
  customer_name?: string | null;
  phone?: string | null;
  fetched_by?: string | null;
  employee_id?: string | null;
  score?: number | null;
  status: "success" | "no_record" | "error" | string;
  source: "real_api" | "cached_30_day" | string;
  error_detail?: string | null;
  created_at: string;
}

export interface CibilApiLogsResponse {
  summary: {
    total_real_api: number;
    cibil_real_api: number;
    experian_real_api: number;
    today_real_api: number;
    month_real_api: number;
    total_cache_hits: number;
  };
  employee_breakdown?: { fetched_by: string; count: number }[];
  logs: CibilApiLogItem[];
  total: number;
  page: number;
  limit: number;
}

export async function getCibilApiLogs(params: {
  page?: number;
  limit?: number;
  search?: string;
  bureau?: string;
  source?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
  requesterId?: string;
}): Promise<CibilApiLogsResponse> {
  const qp = new URLSearchParams();
  if (params.page) qp.set("page", String(params.page));
  if (params.limit) qp.set("limit", String(params.limit));
  if (params.search) qp.set("search", params.search);
  if (params.bureau && params.bureau !== "all") qp.set("bureau", params.bureau);
  if (params.source && params.source !== "all") qp.set("source", params.source);
  if (params.status && params.status !== "all") qp.set("status", params.status);
  if (params.start_date) qp.set("start_date", params.start_date);
  if (params.end_date) qp.set("end_date", params.end_date);

  const response = await fetch(`${API_BASE_URL}/cibil/api-logs?${qp.toString()}`, {
    method: "GET",
    headers: getHeaders(params.requesterId),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || "Failed to fetch CIBIL API logs");
  }
  return response.json();
}
