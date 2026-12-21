import React, { useState, useEffect, useMemo } from "react";
import {
  CreditCard,
  Phone,
  User,
  ShieldCheck,
  TrendingUp,
  AlertCircle,
  AlertTriangle,
  Calculator,
  Scale,
  Coins,
  CheckCircle2,
  FileText,
  HelpCircle,
  Percent,
  Calendar,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Lock,
  ArrowRight,
  Info,
  X,
  CalendarCheck,
  PieChart,
  Hourglass,
  Search,
  Download,
  Landmark,
  ExternalLink
} from "lucide-react";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer
} from "recharts";
import { fetchCibilReport, getStoredCibilReport, CibilReport, CibilAccount, getBureauPdfDownloadUrl, downloadBureauPdf, getCibilFetchAccessRoles } from "../services/cibil";
import { ExperianBureauPdfTemplate } from "./cibil/ExperianBureauPdfTemplate";
import { getStoredAuthSession } from "../utils/authSession";
import { isExemptRole, isReportFresh, getNextAvailableFetchDate, inlineCrossOriginStylesheets, isCreditOpsDepartment, CREDIT_OPS_ONLY_ERROR, formatCibilAccessDeniedMessage, formatFetchedByDisplay, formatFetchedDateTime } from "../utils/cibilUtils";
import { useToast } from "@/hooks/use-toast";
import PolicyModal from "./PolicyModal";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import ErrorBoundary from "@/components/ErrorBoundary";

interface CibilAnalyzerViewProps {
  userId: string;
  userEmail?: string;
  onToggleSidebar: () => void;
  onToggleInsights: () => void;
  onApplyNow?: (loanType: string, amount: number, rate: number, tenure: number, details?: string) => void;
  onTalkToAdvisor?: () => void;
  overrideReport?: CibilReport | null;
  reportId?: string;
}

interface LenderProduct {
  id: string;
  name: string;
  category: string;
  minRate: number;
  maxRate: number;
  minTenureYears: number;
  maxTenureYears: number;
  minMonthlyIncome: number;
  minCibil: number;
  maxFoirPct: number;
  minAmount: number;
  maxAmount: number;
  pros: string[];
  cons: string[];
}

const formatDateRange = (rangeStr: string) => {
  if (!rangeStr || rangeStr === 'N/A') return 'N/A';
  const parts = rangeStr.split(' to ');
  if (parts.length === 2) {
    const formatPart = (p: string) => {
      const match = p.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
      if (match) {
        const [_, day, month, year] = match;
        const date = new Date(`${year}-${month}-${day}`);
        return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      }
      return p;
    };
    return `${formatPart(parts[0])} to ${formatPart(parts[1])}`;
  }
  return rangeStr;
};

const formatCurrency = (val: number) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(val);
};

export default function CibilAnalyzerView({
  userId,
  userEmail,
  onToggleSidebar,
  onToggleInsights,
  onApplyNow,
  onTalkToAdvisor,
  overrideReport = null,
  reportId
}: CibilAnalyzerViewProps) {
  const { toast } = useToast();
  const analyzerRef = React.useRef<HTMLDivElement>(null);

  const isEmployeeId = userId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
  const [userDepartment, setUserDepartment] = useState<string>("");
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [allowedCibilDepartments, setAllowedCibilDepartments] = useState<string[]>(["Credit & Operations"]);
  const [alreadyFetchedNotice, setAlreadyFetchedNotice] = useState<{ fetchedBy: string; fetchedAt: string; nextAvailable: string } | null>(null);

  useEffect(() => {
    const loadPermissions = async () => {
      const storedSession = getStoredAuthSession();
      const sessionDept = storedSession?.department || "";
      const empIdToCheck = isEmployeeId
        ? userId
        : (storedSession?.userId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(storedSession.userId)
            ? storedSession.userId
            : "");

      getCibilFetchAccessRoles()
        .then((res) => {
          if (Array.isArray(res?.allowed_departments)) {
            setAllowedCibilDepartments(res.allowed_departments);
          }
        })
        .catch(() => {});

      if (empIdToCheck) {
        try {
          const { fetchAdvisorProfile } = await import("@/lib/backendAuth");
          const data = await fetchAdvisorProfile(empIdToCheck);
          setUserDepartment(data.department || sessionDept || "");
          setUserPermissions(data.permissions || []);
          return;
        } catch (e) {
          // fall through to cached session
        }
      }

      setUserDepartment(sessionDept);
      setUserPermissions(storedSession?.permissions || []);
    };

    void loadPermissions();
    const handleAdvisorsUpdate = () => void loadPermissions();
    window.addEventListener("finheal:advisors_update", handleAdvisorsUpdate);
    return () => window.removeEventListener("finheal:advisors_update", handleAdvisorsUpdate);
  }, [userId, isEmployeeId]);

  const cibilAccessDeniedMessage = useMemo(() => {
    return formatCibilAccessDeniedMessage(allowedCibilDepartments);
  }, [allowedCibilDepartments]);

  const hasCibilFetchPermission = useMemo(() => {
    const storedSession = getStoredAuthSession();
    const isSuperAdmin = userEmail ? ["admin@finheal.com", "admin@f2finheal.com"].includes(userEmail.toLowerCase()) : false;
    if (isSuperAdmin) return false;
    const isStaffSession = Boolean(isEmployeeId || storedSession?.isStaff || storedSession?.isAdvisor);
    if (!isStaffSession) return false;
    return userPermissions.includes("cibil_fetch");
  }, [userEmail, isEmployeeId, userPermissions]);

  // Core CIBIL Report State
  const [report, setReport] = useState<CibilReport | null>(null);
  const [storedReport, setStoredReport] = useState<CibilReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [isGeneratingCAM, setIsGeneratingCAM] = useState<boolean>(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState<boolean>(false);
  const [isGeneratingAnalysisPDF, setIsGeneratingAnalysisPDF] = useState<boolean>(false);
  const [isGeneratingBureauPDF, setIsGeneratingBureauPDF] = useState<boolean>(false);

  // Form inputs
  const [formName, setFormName] = useState<string>("");
  const [formPhone, setFormPhone] = useState<string>("");
  const [formPan, setFormPan] = useState<string>("");
  const [formBureau, setFormBureau] = useState<"cibil" | "experian">("cibil");

  // Sub-calculator tab state
  const [activeTab, setActiveTab] = useState<"report" | "emi" | "eligibility" | "compare" | "prepayment">("report");

  // Open accounts filter (Bureau Accounts Summary table)
  const [activeAccountFilter, setActiveAccountFilter] = useState<string | null>(null);

  // Loaders Catalog
  const [lenders, setLenders] = useState<LenderProduct[]>([]);
  const [isLoadingLenders, setIsLoadingLenders] = useState<boolean>(true);

  // Pre-Session Prep Checklist Modal States (No checklist modal needed)
  const openAccounts = useMemo(() => {
    if (!report || !report.accounts) return [];
    return report.accounts.filter((a: any) => a.is_active);
  }, [report]);

  const dynamicRecommendations = useMemo(() => {
    if (!report) return [];

    const recs: { title: string; desc: string; rule: string; type: "alert" | "warning" | "info" }[] = [];

    // 1. Check for Late Payments / Bounces in specific accounts
    const lateAccounts = openAccounts.filter(a =>
      a.payment_status &&
      (a.payment_status.includes("Past Due") || a.payment_status.match(/\d+\s*Days/i))
    );
    if (lateAccounts.length > 0) {
      lateAccounts.forEach(la => {
        recs.push({
          title: `Late Payment: ${la.lender}`,
          desc: `An active payment default/late marker is reported in your ${la.type} account with ${la.lender} (outstanding balance of Rs. ${la.outstanding_balance.toLocaleString("en-IN")}).`,
          rule: `Official Policy: Underwriting guidelines (e.g. DL-TATA, HDFC Bank) strictly reject new loan applications if there are active late payments or defaults within the past 12-24 months. Pay this balance immediately and obtain a No Dues Certificate (NDC) to rectify.`,
          type: "alert"
        });
      });
    }

    // 2. Check for High Debt-to-income (FOIR) or Utilization
    const utilization = report.metrics?.credit_utilization_pct || 0;
    if (utilization > 30) {
      recs.push({
        title: "High Credit Card Utilization",
        desc: `Your credit card utilization is currently at ${utilization}%, exceeding the healthy threshold of 30%.`,
        rule: `Official Policy: Standard bank criteria define card utilization >30% as high risk/dependency, negatively impacting credit scoring. Prepay your outstanding card bills before the statement generation date.`,
        type: "warning"
      });
    }

    // 3. Check for multiple small ticket loans (unnecessary CD/PL loans)
    const smallLoans = openAccounts.filter(a =>
      a.type.toLowerCase().includes("consumer") ||
      a.type.toLowerCase().includes("durable") ||
      (a.type.toLowerCase().includes("personal") && a.sanctioned_amount <= 50000)
    );
    if (smallLoans.length >= 2) {
      const names = smallLoans.map(l => l.lender).slice(0, 3).join(", ");
      recs.push({
        title: "Multiple Small Ticket Loans",
        desc: `You have ${smallLoans.length} active consumer durable/micro loans (with ${names}).`,
        rule: `Official Policy: Multiple micro-loans create a "credit hungry" pattern in underwriting. Pre-closing small consumer/personal loans instantly improves your Debt-to-Income (FOIR) ratios for larger home/business loans.`,
        type: "info"
      });
    }

    // 4. Secured Loan Mix
    const securedCount = report.metrics?.secured_loans_count || 0;
    if (securedCount === 0) {
      recs.push({
        title: "Imbalanced Portfolio Mix",
        desc: "Your credit profile contains 0 secured loans (e.g. Home, Auto, Gold, or FD-backed loans).",
        rule: "Official Policy: Underwriting scoring models favor profiles showing a balance of secured and unsecured credit lines to verify asset-backed repayment patterns.",
        type: "info"
      });
    }

    // Fallback if profile is healthy
    if (recs.length === 0) {
      recs.push({
        title: "Excellent Credit Profile",
        desc: "Your active accounts do not exhibit any late payments, high utilization, or imbalanced credit mix patterns.",
        rule: "Official Policy: Maintain card utilization below 30% and ensure zero defaults to qualify for premium interest rates and priority processing.",
        type: "info"
      });
    }

    return recs;
  }, [report, openAccounts]);

  // Pre-Session Prep Checklist Modal States (No checklist modal needed)
  const [isAgendaModalOpen, setIsAgendaModalOpen] = useState<boolean>(false);
  const [compiledAgenda, setCompiledAgenda] = useState<string[]>([]);

  const handleTalkToAdvisorClick = () => {
    const realRecs = dynamicRecommendations.filter(r => r.title !== "Excellent Credit Profile");
    const agendaArray = realRecs.length > 0
      ? realRecs.map(r => `${r.title}: ${r.desc}`)
      : ["Review my overall credit profile and healthy credit habits."];

    setCompiledAgenda(agendaArray);
    setIsAgendaModalOpen(true);
  };

  const handleConsultPrepaymentClick = () => {
    const agendaArray = [
      `Debt Prepayment Review: Standard Interest of Rs. ${prepaymentOutput.standardInterest.toLocaleString("en-IN")} vs Prepaid Interest of Rs. ${prepaymentOutput.prepaidInterest.toLocaleString("en-IN")}, aiming to save Rs. ${prepaymentOutput.interestSaved.toLocaleString("en-IN")} and reduce tenure by ${prepaymentOutput.tenureReductionYears} years.`
    ];
    setCompiledAgenda(agendaArray);
    setIsAgendaModalOpen(true);
  };

  const handleProceedToBooking = () => {
    localStorage.setItem("finheal_pending_appointment_agenda", JSON.stringify(compiledAgenda));
    setIsAgendaModalOpen(false);
    if (onTalkToAdvisor) {
      onTalkToAdvisor();
    } else {
      window.location.href = "/advisor";
    }
  };

  // --- Sub-Calculator States ---
  // 1. EMI Calculator
  const [emiAmount, setEmiAmount] = useState<string>("500000");
  const [emiRate, setEmiRate] = useState<string>("10.5");
  const [emiTenure, setEmiTenure] = useState<string>("5");

  // 2. Eligibility
  const [eligIncome, setEligIncome] = useState<string>("75000");
  const [eligEmi, setEligEmi] = useState<string>("10000");
  const [eligLoanType, setEligLoanType] = useState<string>("home");
  const [eligTenure, setEligTenure] = useState<string>("20");

  // 3. Compare Loans
  const [compAmountA, setCompAmountA] = useState<string>("1000000");
  const [compRateA, setCompRateA] = useState<string>("9.5");
  const [compTenureA, setCompTenureA] = useState<string>("15");
  const [compAmountB, setCompAmountB] = useState<string>("1000000");
  const [compRateB, setCompRateB] = useState<string>("11.0");
  const [compTenureB, setCompTenureB] = useState<string>("10");

  // 4. Prepayment
  const [prepAmount, setPrepAmount] = useState<string>("500000");
  const [prepRate, setPrepRate] = useState<string>("12.0");
  const [prepTenure, setPrepTenure] = useState<string>("5");
  const [prepExtraPay, setPrepExtraPay] = useState<string>("5000");
  const [prepLumpSum, setPrepLumpSum] = useState<string>("50000");
  const [prepLumpMonth, setPrepLumpMonth] = useState<string>("12");

  // Privacy Policy state
  const [agreedToTerms, setAgreedToTerms] = useState<boolean>(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState<boolean>(false);
  const [activeTermsTab, setActiveTermsTab] = useState<"credit-consent" | "terms-of-use" | "privacy-policy" | "dpdp-notice" | "data-retention">("credit-consent");

  // BSA States
  const [bsaUploading, setBsaUploading] = useState<boolean>(false);
  const [bsaVerified, setBsaVerified] = useState<boolean>(false);
  const [bsaPassword, setBsaPassword] = useState<string>("");
  const [bsaError, setBsaError] = useState<string | null>(null);
  const [bsaExcelUrl, setBsaExcelUrl] = useState<string | null>(null);
  const [selectedBsaFile, setSelectedBsaFile] = useState<File | null>(null);

  // Automatically reset attached file & BSA form state whenever active CIBIL report changes
  useEffect(() => {
    setSelectedBsaFile(null);
    setBsaPassword("");
    setBsaError(null);
  }, [report?.id, report?.pan]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedBsaFile(file);
      setBsaError(null);
    }
  };

  const submitBsaAnalysis = async () => {
    if (!selectedBsaFile) return;

    setBsaUploading(true);
    setBsaError(null);

    const formData = new FormData();
    formData.append("user_id", userId);
    formData.append("file", selectedBsaFile);
    if (bsaPassword) {
      formData.append("password", bsaPassword);
    }
    const activeReportId = report?.id || reportId;
    if (activeReportId) {
      formData.append("report_id", activeReportId);
    }

    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || "/api/v1";
      const configuredApiKey = import.meta.env.VITE_API_KEY?.trim();
      const headers: Record<string, string> = {};
      if (configuredApiKey) {
        headers["Authorization"] = `Bearer ${configuredApiKey}`;
        headers["X-API-Key"] = configuredApiKey;
      }
      
      const session = getStoredAuthSession();
      const activeUserId = session?.userId || userId;
      if (activeUserId) {
        headers["X-Requester-ID"] = activeUserId;
      }

      const res = await fetch(`${apiBase}/cibil/bsa/upload`, {
        method: "POST",
        headers,
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to analyze bank statement");
      }

      if (data.excel_report_url) {
        setBsaExcelUrl(data.excel_report_url);
      }
      setBsaVerified(true);
      toast({
        title: "Bank Statement Analyzed",
        description: "Your bank statement has been successfully processed and metrics updated.",
        variant: "default",
      });
    } catch (err: any) {
      console.error("BSA Upload Error:", err);
      setBsaError(err.message || "An error occurred while uploading");
      toast({
        title: "Upload Failed",
        description: err.message || "Failed to analyze statement",
        variant: "destructive",
      });
    } finally {
      setBsaUploading(false);
    }
  };

  // Synchronize BSA state from the CIBIL report
  useEffect(() => {
    if (report?.bsa_analysis) {
      setBsaVerified(true);
      if (report.bsa_analysis.excel_report_url) {
        setBsaExcelUrl(report.bsa_analysis.excel_report_url);
      }
    } else {
      setBsaVerified(false);
      setBsaExcelUrl(null);
    }
  }, [report]);

  // Fetch initial stored CIBIL report and lenders catalog on mount
  useEffect(() => {
    async function init() {
      if (overrideReport) {
        setStoredReport(overrideReport);
        setReport(overrideReport);
        setIsLoading(false);


        try {
          const apiBase = import.meta.env.VITE_API_BASE_URL || "/api/v1";
          const res = await fetch(`${apiBase}/lenders`);
          if (res.ok) {
            const data = await res.json();
            setLenders(data);
          }
        } catch (err) {
          console.error("Failed to load lenders catalog:", err);
        } finally {
          setIsLoadingLenders(false);
        }
        return;
      }

      try {
        setIsLoading(true);
        // Do not auto-load stored report on mount/refresh to ensure a blank checker page
        /*
        const reportData = await getStoredCibilReport(userId);
        if (reportData) {
          setStoredReport(reportData);
          setReport(reportData);
        }
        */
      } catch (err) {
        console.log("No stored CIBIL report found on mount:", err);
      } finally {
        setIsLoading(false);
      }

      try {
        const apiBase = import.meta.env.VITE_API_BASE_URL || "/api/v1";
        const res = await fetch(`${apiBase}/lenders`);
        if (res.ok) {
          const data = await res.json();
          setLenders(data);
        }
      } catch (err) {
        console.error("Failed to load lenders catalog:", err);
      } finally {
        setIsLoadingLenders(false);
      }
    }
    init();
  }, [userId, overrideReport]);

  // Cap eligibility EMI at gross income
  useEffect(() => {
    const income = Number(eligIncome) || 0;
    const emi = Number(eligEmi) || 0;
    if (emi > income) {
      setEligEmi(String(income));
    }
  }, [eligIncome, eligEmi]);

  // Phone and PAN input change handlers to strictly enforce formatting rules
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "");
    if (val.length <= 10) {
      setFormPhone(val);
    }
  };

  const handlePanChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (rawVal.length > 10) return;

    let formatted = "";
    for (let i = 0; i < rawVal.length; i++) {
      const char = rawVal[i];
      if (i < 5) {
        if (/[A-Z]/.test(char)) formatted += char;
      } else if (i < 9) {
        if (/[0-9]/.test(char)) formatted += char;
      } else {
        if (/[A-Z]/.test(char)) formatted += char;
      }
    }
    setFormPan(formatted);
  };

  // Handle Form Submit
  const handleFetchReport = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!hasCibilFetchPermission) {
      toast({ title: "Access Denied", description: cibilAccessDeniedMessage || CREDIT_OPS_ONLY_ERROR, variant: "destructive" });
      return;
    }

    // Validations
    if (!formName.trim()) {
      toast({ title: "Name Required", description: "Please enter your full name.", variant: "destructive" });
      return;
    }
    if (formPhone.replace(/\D/g, "").length < 10) {
      toast({ title: "Invalid Phone", description: "Please enter a valid 10-digit mobile number.", variant: "destructive" });
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(formPan.trim())) {
      toast({ title: "Invalid PAN Card", description: "Standard PAN card format is ABCDE1234F.", variant: "destructive" });
      return;
    }

    setIsFetching(true);
    setReport(null);
    setAlreadyFetchedNotice(null);
    try {
      const result = await fetchCibilReport(userId, formName, formPhone, formPan.toUpperCase(), formBureau);
      setReport(result);
      setStoredReport(result);

      if (result.already_fetched) {
        const fetchedByName = formatFetchedByDisplay(result.fetched_by);
        const fetchedDateStr = formatFetchedDateTime(result.fetched_at);
        const nextAvailableStr = getNextAvailableFetchDate(result.fetched_at);
        setAlreadyFetchedNotice({ fetchedBy: fetchedByName, fetchedAt: fetchedDateStr, nextAvailable: nextAvailableStr });
        toast({
          title: "Already Fetched (30-Day Lock)",
          description: `Previously fetched by ${fetchedByName}${fetchedDateStr ? ` on ${fetchedDateStr}` : ""}. Showing saved report${nextAvailableStr ? ` (next fresh fetch: ${nextAvailableStr})` : ""}.`,
        });
      } else {
        toast({
          title: "Report Retrieved!",
          description: `Successfully fetched credit report. ${(result.bureau || formBureau).toUpperCase()} Score: ${result.score}`,
          variant: "default"
        });
        // Trigger update event to notify wellness score sidebar
        const event = new CustomEvent("finheal:wellness_update");
        window.dispatchEvent(event);
        window.dispatchEvent(new CustomEvent("finheal:cibil_update"));
      }
    } catch (err: any) {
      toast({
        title: "Fetch Failed",
        description: err.message || "Something went wrong fetching your credit profile.",
        variant: "destructive"
      });
    } finally {
      setIsFetching(false);
    }
  };

  const handleGenerateCAM = async () => {
    if (!report) return;
    setIsGeneratingCAM(true);
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || "/api/v1";
      const configuredApiKey = import.meta.env.VITE_API_KEY?.trim();
      const headers: Record<string, string> = {};
      if (configuredApiKey) {
        headers["Authorization"] = `Bearer ${configuredApiKey}`;
        headers["X-API-Key"] = configuredApiKey;
      }

      const activeReportId = (report && report.id) ? report.id : reportId;
      const requestUrl = activeReportId
        ? `${apiBase}/cibil/cam/generate/${userId}?report_id=${activeReportId}`
        : `${apiBase}/cibil/cam/generate/${userId}`;

      const res = await fetch(requestUrl, { headers });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to generate CAM Excel report.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const cleanName = report.name.replace(/[^a-zA-Z0-9_]/g, "_");
      link.setAttribute("href", url);
      link.setAttribute("download", `CAM_Report_${cleanName}.xlsx`);
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        title: "CAM Generated!",
        description: "Your Credit Appraisal Memorandum report has been downloaded successfully.",
        variant: "default"
      });
    } catch (err: any) {
      console.error("Error generating CAM:", err);
      toast({
        title: "Generation Failed",
        description: err.message || "Failed to generate CAM Excel report.",
        variant: "destructive"
      });
    } finally {
      setIsGeneratingCAM(false);
    }
  };

  const handleDownloadAnalysisPDF = async () => {
    if (!report) return;
    setIsGeneratingAnalysisPDF(true);
    setIsGeneratingPDF(true);

    let clone: HTMLElement | null = null;
    try {
      const html2canvas = (await import("html2canvas-pro")).default;
      const { jsPDF } = await import("jspdf");
      await inlineCrossOriginStylesheets();
      const element = analyzerRef.current;
      if (!element) {
        throw new Error("Report element not found in DOM");
      }

      // Create an offscreen clone of the report element to capture the full expanded height
      clone = element.cloneNode(true) as HTMLElement;
      clone.classList.add("cibil-pdf-downloading");

      // Style the clone to render offscreen and expand to its natural height
      clone.style.setProperty("position", "absolute", "important");
      clone.style.setProperty("top", "0", "important");
      clone.style.setProperty("left", "-9999px", "important");
      clone.style.setProperty("width", "1024px", "important");
      clone.style.setProperty("height", "auto", "important");
      clone.style.setProperty("max-height", "none", "important");
      clone.style.setProperty("overflow", "visible", "important");
      clone.style.setProperty("display", "block", "important");

      // Expand all scrollable containers inside the clone
      const scrollableElements = Array.from(clone.querySelectorAll(".cibil-print-scrollable")) as HTMLElement[];
      scrollableElements.forEach(el => {
        el.style.setProperty("height", "auto", "important");
        el.style.setProperty("min-height", "0", "important");
        el.style.setProperty("max-height", "none", "important");
        el.style.setProperty("overflow", "visible", "important");
        el.style.setProperty("display", "block", "important");
      });

      // Hide all elements with print-hide class inside the clone
      const hideElements = Array.from(clone.querySelectorAll(".cibil-print-hide")) as HTMLElement[];
      hideElements.forEach(el => {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      });

      document.body.appendChild(clone);

      // Wait for layout reflow
      await new Promise(resolve => setTimeout(resolve, 350));

      // Adjust positions of elements in the clone to avoid breaking them across A4 page splits
      const cloneWidth = clone.clientWidth || 1024;
      const pageHeightPx = Math.floor(cloneWidth * 1.45789); // A4 printable area ratio (277 / 190) -> ~1493px

      const breakables = Array.from(clone.querySelectorAll([
        ".divide-y > div",
        ".divide-y > a",
        "tr",
        "h1", "h2", "h3", "h4"
      ].join(", "))) as HTMLElement[];

      const cloneRect = clone.getBoundingClientRect();

      breakables.forEach(el => {
        const elRect = el.getBoundingClientRect();
        const top = elRect.top - cloneRect.top;
        const height = elRect.height;
        const bottom = top + height;

        const pageNumStart = Math.floor(top / pageHeightPx);
        const pageNumEnd = Math.floor(bottom / pageHeightPx);

        if (pageNumStart !== pageNumEnd && height < pageHeightPx) {
          const topOnPage = top % pageHeightPx;
          const remainingPageSpace = pageHeightPx - topOnPage;

          const spacer = document.createElement("div");
          spacer.style.height = `${remainingPageSpace}px`;
          spacer.style.width = "100%";
          spacer.style.clear = "both";

          if (el.parentNode) {
            el.parentNode.insertBefore(spacer, el);
          }
        }
      });

      // Generate canvas from the adjusted offscreen clone
      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        scrollX: 0,
        scrollY: 0,
        windowWidth: 1024
      });

      const imgData = canvas.toDataURL("image/jpeg", 0.95);

      // A4 dimensions: 210mm x 297mm
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const margin = 10;
      const contentWidth = pdfWidth - (margin * 2); // 190mm
      const contentHeight = 277; // Exactly 277mm printable area (10mm to 287mm)

      // Calculate how the canvas height maps to PDF height
      const imgWidth = contentWidth;
      const imgHeight = (canvas.height * contentWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = margin;

      // Mask function to cover top/bottom margins with solid white rectangles
      const drawMarginMasks = (pdfDoc: typeof pdf) => {
        pdfDoc.setFillColor(255, 255, 255);
        pdfDoc.rect(0, 0, pdfWidth, margin, "F"); // Top margin mask
        pdfDoc.rect(0, pdfHeight - margin, pdfWidth, margin, "F"); // Bottom margin mask
      };

      // Page 1
      pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight);
      drawMarginMasks(pdf);
      heightLeft -= contentHeight;

      // Additional pages
      while (heightLeft > 0) {
        position = (heightLeft - imgHeight) + margin;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight);
        drawMarginMasks(pdf);
        heightLeft -= contentHeight;
      }

      // Post-process to draw elegant divider lines, header & footer labels, and page numbers
      const totalPages = (pdf.internal as any).getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);

        // Draw thin horizontal separator lines
        pdf.setDrawColor(229, 231, 235); // gray-200
        pdf.setLineWidth(0.2);
        pdf.line(margin, margin, pdfWidth - margin, margin); // Top line
        pdf.line(margin, pdfHeight - margin, pdfWidth - margin, pdfHeight - margin); // Bottom line

        // Draw Header text
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7.5);
        pdf.setTextColor(156, 163, 175); // gray-400
        pdf.text(`CREDIT REPORT ANALYZER • ${(report.bureau || "CIBIL").toUpperCase()}`, margin, margin - 3.5);

        pdf.setFont("helvetica", "normal");
        pdf.text(`CLIENT: ${report.name.toUpperCase()}`, pdfWidth - margin, margin - 3.5, { align: "right" });

        // Draw Footer text
        pdf.text("F2 FINTECH • CREDIT REPORT ANALYSER", margin, pdfHeight - margin + 5.5);
        pdf.text(`Page ${i} of ${totalPages}`, pdfWidth - margin, pdfHeight - margin + 5.5, { align: "right" });
      }

      pdf.save(`Credit_Analysis_${report.name.replace(/[^a-zA-Z0-9_]/g, "_")}.pdf`);

      toast({
        title: "PDF Saved!",
        description: "Your platform credit analysis report has been saved successfully.",
        variant: "default"
      });
    } catch (err: any) {
      console.error("PDF generation failed:", err);
      toast({
        title: "Download Failed",
        description: err.message || "Failed to compile PDF report.",
        variant: "destructive"
      });
    } finally {
      if (clone && clone.parentNode) {
        document.body.removeChild(clone);
      }
      setIsGeneratingAnalysisPDF(false);
      setIsGeneratingPDF(false);
    }
  };

  const handleDownloadPDF = handleDownloadAnalysisPDF;

  const handleDownloadExperianPDF = async () => {
    if (!report) {
      toast({ title: "Report Not Ready", description: "Please fetch the credit report first.", variant: "destructive" });
      return;
    }
    setIsGeneratingBureauPDF(true);
    let container: HTMLDivElement | null = null;
    let root: import("react-dom/client").Root | null = null;
    try {
      const html2canvas = (await import("html2canvas-pro")).default;
      const { jsPDF } = await import("jspdf");
      const { createRoot } = await import("react-dom/client");

      container = document.createElement("div");
      container.style.cssText = "position:fixed;left:-9999px;top:0;width:794px;background:white;z-index:-9999;overflow:visible;";
      document.body.appendChild(container);

      root = createRoot(container);
      root.render(
        React.createElement(ExperianBureauPdfTemplate, { report })
      );

      // Wait for React to finish rendering all pages
      await new Promise(resolve => setTimeout(resolve, 250));

      const pageElements = Array.from(container.querySelectorAll(".experian-pdf-page")) as HTMLElement[];
      if (pageElements.length === 0) {
        throw new Error("Template rendered but no pages found. Please try again.");
      }

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < pageElements.length; i++) {
        if (i > 0) pdf.addPage();
        const pageCanvas = await html2canvas(pageElements[i], {
          scale: 1.5,
          useCORS: true,
          logging: false,
          allowTaint: true,
          backgroundColor: "#ffffff",
          width: 794,
          height: 1123,
        });
        const pageImgData = pageCanvas.toDataURL("image/jpeg", 0.88);
        pdf.addImage(pageImgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "FAST");
      }

      const cleanName = (report.name || "User").replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "");
      const fileName = `Experian_Credit_Report_${cleanName}.pdf`;
      pdf.save(fileName);

      toast({
        title: "✅ Experian Report Downloaded",
        description: `Downloaded ${fileName} (${pageElements.length} pages)`,
        variant: "default",
      });
    } catch (err: any) {
      console.error("Error generating Experian PDF:", err);
      toast({
        title: "Download Failed",
        description: err.message || "Failed to generate Experian PDF report.",
        variant: "destructive",
      });
    } finally {
      if (root) {
        try {
          root.unmount();
        } catch (_) {}
      }
      if (container && container.parentNode) {
        container.parentNode.removeChild(container);
      }
      setIsGeneratingBureauPDF(false);
    }
  };

  const handleDownloadBureauReport = async (e?: React.MouseEvent) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (!report) return;

    const bureau = (report.bureau || formBureau || "cibil").toLowerCase();

    // 1. If bureau is Experian
    if (bureau === "experian") {
      const isDirectPdf = report.pdf_url && (report.pdf_url.toLowerCase().split("?")[0].endsWith(".pdf") || report.pdf_url.includes(".pdf?"));
      if (isDirectPdf) {
        setIsGeneratingBureauPDF(true);
        try {
          const cleanName = (report.name || "User").replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "");
          await downloadBureauPdf(report.pdf_url, `Experian_Credit_Report_${cleanName}.pdf`);
          toast({
            title: "Download Complete",
            description: "Experian PDF report has been downloaded.",
            variant: "default",
          });
        } catch (err: any) {
          await handleDownloadExperianPDF();
        } finally {
          setIsGeneratingBureauPDF(false);
        }
        return;
      }
      // If no direct PDF URL from Experian, render official ExperianBureauPdfTemplate
      await handleDownloadExperianPDF();
      return;
    }

    // 2. If bureau is CIBIL
    if (report.pdf_url) {
      const isDirectPdf = report.pdf_url.toLowerCase().split("?")[0].endsWith(".pdf") || report.pdf_url.includes(".pdf?");
      if (isDirectPdf) {
        setIsGeneratingBureauPDF(true);
        try {
          const cleanName = (report.name || "User").replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "");
          await downloadBureauPdf(report.pdf_url, `CIBIL_Report_${cleanName}.pdf`);
          toast({
            title: "Download Complete",
            description: "CIBIL PDF report has been downloaded.",
            variant: "default",
          });
        } catch (err: any) {
          window.open(report.pdf_url, "_blank", "noopener,noreferrer");
        } finally {
          setIsGeneratingBureauPDF(false);
        }
      } else {
        window.open(report.pdf_url, "_blank", "noopener,noreferrer");
      }
      return;
    }

    // Fallback: If no direct CIBIL PDF URL provided by bureau API, generate analysis PDF
    await handleDownloadAnalysisPDF();
  };

  // Score Band Color Helper
  const scoreTheme = useMemo(() => {
    if (!report) return { color: "text-gray-400", border: "border-gray-200", bg: "bg-gray-50", fill: "#9ca3af" };
    if (report.bureau?.toLowerCase() === "bsa_standalone") {
      return { color: "text-gray-500", border: "border-gray-300", bg: "bg-gray-50", fill: "#9ca3af", gradient: "from-gray-400 to-gray-500" };
    }
    const score = report.score;
    if (score >= 750) return { color: "text-emerald-500", border: "border-emerald-200", bg: "bg-emerald-50", fill: "#10b981", gradient: "from-emerald-500 to-teal-500" };
    if (score >= 700) return { color: "text-blue-500", border: "border-blue-200", bg: "bg-blue-50", fill: "#3b82f6", gradient: "from-blue-500 to-indigo-500" };
    if (score >= 630) return { color: "text-amber-500", border: "border-amber-200", bg: "bg-amber-50", fill: "#f59e0b", gradient: "from-amber-500 to-orange-500" };
    return { color: "text-rose-500", border: "border-rose-200", bg: "bg-rose-50", fill: "#f43f5e", gradient: "from-rose-500 to-red-500" };
  }, [report]);

  // SVG circular properties for Score Gauge
  const scoreGauge = useMemo(() => {
    if (!report) return { dashArray: 0, dashOffset: 0 };
    const radius = 80;
    const circumference = 2 * Math.PI * radius;
    // Map CIBIL score (300-900) to 0-100 percentage
    const pct = Math.max(0, Math.min(100, ((report.score - 300) / 600) * 100));
    const strokeLength = (pct / 100) * circumference;
    const offset = circumference - strokeLength;
    return {
      radius,
      circumference,
      dashArray: circumference,
      dashOffset: offset
    };
  }, [report]);

  // --- Calculations Logic ---

  // 1. EMI Calculations
  const emiOutput = useMemo(() => {
    const amt = Number(emiAmount) || 0;
    const rate = Number(emiRate) || 0;
    const tenure = Number(emiTenure) || 1;
    const monthlyRate = rate / 12 / 100;
    const totalMonths = tenure * 12;

    const emi = monthlyRate === 0
      ? amt / totalMonths
      : (amt * monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) / (Math.pow(1 + monthlyRate, totalMonths) - 1);

    const totalPayable = emi * totalMonths;
    const totalInterest = totalPayable - amt;

    return {
      monthlyPayment: Math.round(emi),
      totalPayable: Math.round(totalPayable),
      totalInterest: Math.round(totalInterest),
    };
  }, [emiAmount, emiRate, emiTenure]);

  // 2. Loan Eligibility Checker using CIBIL & Lenders Catalog
  const eligibilityOutput = useMemo(() => {
    const cibilVal = report ? report.score : 700;
    const income = Number(eligIncome) || 0;
    const existingEmi = Number(eligEmi) || 0;
    const tenure = Number(eligTenure) || 1;

    // Dynamic acceptable FOIR based on gross monthly income
    let maxFoirPct = 50;
    if (income <= 50000) {
      maxFoirPct = 50;
    } else if (income <= 70000) {
      maxFoirPct = 60;
    } else if (income < 100000) {
      maxFoirPct = 65;
    } else {
      maxFoirPct = 70;
    }

    const maxAffordableEmi = Math.max(0, (income * (maxFoirPct / 100)) - existingEmi);
    const foirPct = income > 0 ? ((existingEmi + maxAffordableEmi) / income) * 100 : 0;

    // Filter and map lenders
    const matched = lenders.filter(l => l.category === eligLoanType).map(l => {
      const reasons: string[] = [];
      let eligible = true;

      // Gate 1: CIBIL check
      if (cibilVal < l.minCibil) {
        eligible = false;
        reasons.push(`CIBIL score ${cibilVal} is below lender minimum of ${l.minCibil}`);
      }
      // Gate 2: Income check
      if (income < l.minMonthlyIncome) {
        eligible = false;
        reasons.push(`Monthly income ${income.toLocaleString("en-IN")} is below lender minimum of ${l.minMonthlyIncome.toLocaleString("en-IN")}`);
      }
      // Gate 3: Tenure check
      if (tenure > l.maxTenureYears) {
        eligible = false;
        reasons.push(`Tenure exceeds lender max of ${l.maxTenureYears} years`);
      }

      // Calculate maximum eligible loan amount
      const monthlyRate = l.minRate / 12 / 100;
      const totalMonths = tenure * 12;
      let calculatedLimit = 0;
      if (maxAffordableEmi > 0 && monthlyRate > 0) {
        calculatedLimit = (maxAffordableEmi * (Math.pow(1 + monthlyRate, totalMonths) - 1)) / (monthlyRate * Math.pow(1 + monthlyRate, totalMonths));
      } else if (maxAffordableEmi > 0) {
        calculatedLimit = maxAffordableEmi * totalMonths;
      }

      const maxLimit = Math.min(calculatedLimit, l.maxAmount);

      if (maxLimit < l.minAmount) {
        eligible = false;
        reasons.push(`Max eligible amount is below lender minimum loan size of ${l.minAmount.toLocaleString("en-IN")}`);
      }

      // Likelihood rating
      let likelihood: "High" | "Medium" | "Low" | "Ineligible" = "Ineligible";
      if (!eligible) {
        likelihood = "Ineligible";
      } else {
        const scoreDiff = cibilVal - l.minCibil;
        if (scoreDiff >= 50 && foirPct < 45) likelihood = "High";
        else if (scoreDiff >= 20) likelihood = "Medium";
        else likelihood = "Low";
      }

      return {
        lender: l,
        eligibleLimit: eligible ? Math.round(maxLimit) : 0,
        likelihood,
        reasons
      };
    });

    // Sort: High likelihood first, ineligible last
    const sorted = [...matched].sort((a, b) => {
      const order = { High: 0, Medium: 1, Low: 2, Ineligible: 3 };
      return order[a.likelihood] - order[b.likelihood];
    });

    return {
      maxAffordableEmi: Math.round(maxAffordableEmi),
      foirPct: Math.round(foirPct),
      offers: sorted,
      maxFoirPct
    };
  }, [report, lenders, eligIncome, eligEmi, eligLoanType, eligTenure]);

  // 3. Comparison Output
  const comparisonOutput = useMemo(() => {
    const calculateEmi = (amt: number, rate: number, tenure: number) => {
      const monthlyRate = rate / 12 / 100;
      const totalMonths = tenure * 12;
      const emi = monthlyRate === 0
        ? amt / totalMonths
        : (amt * monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) / (Math.pow(1 + monthlyRate, totalMonths) - 1);
      return {
        emi: Math.round(emi),
        totalPayable: Math.round(emi * totalMonths),
        totalInterest: Math.round((emi * totalMonths) - amt)
      };
    };

    const loanA = calculateEmi(Number(compAmountA) || 0, Number(compRateA) || 0, Number(compTenureA) || 1);
    const loanB = calculateEmi(Number(compAmountB) || 0, Number(compRateB) || 0, Number(compTenureB) || 1);

    return {
      loanA,
      loanB,
      emiDiff: Math.abs(loanA.emi - loanB.emi),
      interestDiff: Math.abs(loanA.totalInterest - loanB.totalInterest),
      bestLoan: loanA.totalPayable < loanB.totalPayable ? "Loan A" : "Loan B"
    };
  }, [compAmountA, compRateA, compTenureA, compAmountB, compRateB, compTenureB]);

  // 4. Prepayment Output
  const prepaymentOutput = useMemo(() => {
    const amt = Number(prepAmount) || 0;
    const rate = Number(prepRate) || 0;
    const tenure = Number(prepTenure) || 1;
    const extraEmi = Number(prepExtraPay) || 0;
    const lumpSum = Number(prepLumpSum) || 0;
    const lumpMonth = Number(prepLumpMonth) || 0;

    const monthlyRate = rate / 12 / 100;
    const totalMonths = tenure * 12;
    const standardEmi = monthlyRate === 0
      ? amt / totalMonths
      : (amt * monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) / (Math.pow(1 + monthlyRate, totalMonths) - 1);

    const standardTotalInterest = (standardEmi * totalMonths) - amt;

    // Simulate prepayment path
    let balance = amt;
    let monthsElapsed = 0;
    let prepaidInterestPaid = 0;

    while (balance > 0 && monthsElapsed < 600) {
      monthsElapsed += 1;
      const interestForMonth = balance * monthlyRate;
      let principalForMonth = standardEmi - interestForMonth;

      // Add extra monthly prepayment
      principalForMonth += extraEmi;

      // Add lumpsum payment if active month
      if (monthsElapsed === lumpMonth) {
        principalForMonth += lumpSum;
      }

      if (balance <= principalForMonth) {
        prepaidInterestPaid += interestForMonth;
        balance = 0;
      } else {
        prepaidInterestPaid += interestForMonth;
        balance -= principalForMonth;
      }
    }

    const interestSaved = Math.max(0, standardTotalInterest - prepaidInterestPaid);
    const monthsSaved = Math.max(0, totalMonths - monthsElapsed);
    const tenureReductionYears = (monthsSaved / 12).toFixed(1);

    return {
      standardEmi: Math.round(standardEmi),
      standardInterest: Math.round(standardTotalInterest),
      prepaidInterest: Math.round(prepaidInterestPaid),
      interestSaved: Math.round(interestSaved),
      monthsSaved,
      tenureReductionYears,
      monthsElapsed
    };
  }, [prepAmount, prepRate, prepTenure, prepExtraPay, prepLumpSum, prepLumpMonth]);

  // Loading state skeleton
  if (isLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-[12px]">
          <div className="h-[48px] w-[48px] animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-[14px] font-medium text-gray-500">Initializing...</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={analyzerRef} className="cibil-view flex h-full w-full flex-col overflow-hidden bg-gray-50 lg:rounded-[20px] lg:border lg:border-gray-200 cibil-print-section">

      {/* Header */}
      <header className="flex items-center justify-between border-b border-gray-100 bg-white px-[20px] py-[16px] shrink-0">
        <div className="flex items-center gap-[10px]">
          <button
            onClick={onToggleSidebar}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-[8px] bg-gray-50 hover:bg-gray-100 lg:hidden cursor-pointer"
            aria-label="Toggle Navigation"
          >
            ☰
          </button>
          <div className="w-[36px] h-[36px] rounded-[10px] bg-primary/10 flex items-center justify-center text-primary">
            <CreditCard className="w-[20px] h-[20px]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[16px] font-bold text-gray-800 tracking-tight">Credit Report Analyzer</h1>
              {report && (
                <>
                  <span className="text-[11px] bg-primary/10 text-primary font-bold px-2.5 py-0.5 rounded-full inline-block cibil-pdf-only-name">
                    {report.name}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md inline-block uppercase border shadow-xs ${(report.bureau || "").toLowerCase() === "experian"
                      ? "bg-purple-50 text-purple-700 border-purple-200"
                      : (report.bureau || "").toLowerCase() === "bsa_standalone"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-blue-50 text-blue-700 border-blue-200"
                    }`}>
                    {(report.bureau || "").toLowerCase() === "bsa_standalone" ? "BSA" : (report.bureau || "CIBIL")}
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] font-medium text-gray-400 uppercase tracking-[0.5px]">Official Credit Diagnostic Toolkit</p>
          </div>
        </div>

        {/* Download Analysis Button */}
        {report && (
          <div className="shrink-0 cibil-print-hide">
            <button
              onClick={handleDownloadAnalysisPDF}
              disabled={isGeneratingAnalysisPDF}
              className="flex items-center gap-[6px] bg-primary hover:bg-opacity-95 text-white px-[16px] py-[8px] rounded-[12px] text-[12px] font-bold shadow-sm transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] border-none bg-none disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <FileText className="w-[14px] h-[14px]" />
              <span>{isGeneratingAnalysisPDF ? "Downloading..." : "Download Analysis"}</span>
            </button>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-[20px] min-h-0 cibil-print-scrollable">        {!report ? (
        // State A: Form to retrieve CIBIL Report
        <div className="mx-auto max-w-[520px] my-[24px]">
          <div className="rounded-[20px] border border-gray-200 bg-white p-[28px] shadow-lg relative overflow-hidden">
            {/* Premium top gradient line */}
            <div className="absolute top-0 left-0 right-0 h-[4px] bg-gradient-to-r from-primary via-[#4a5cf0] to-[#6366f1]" />

            {!hasCibilFetchPermission ? (
              <div className="text-center py-4">
                <div className="mx-auto w-[44px] h-[44px] rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500 mb-3">
                  <Lock className="w-[20px] h-[20px]" />
                </div>
                <h2 className="text-[18px] font-bold text-gray-800">Credit Check Locked</h2>
                <p className="text-[11px] text-rose-500 mt-[2px] font-semibold">Access Denied</p>
                <div className="my-4 p-4 rounded-[14px] bg-rose-50 border border-rose-100 text-rose-900 text-center">
                  <p className="text-[13px] leading-normal text-rose-700 font-bold">
                    {cibilAccessDeniedMessage}
                  </p>
                </div>
                {storedReport && (
                  <button
                    type="button"
                    onClick={() => setReport(storedReport)}
                    className="w-full bg-primary text-white font-bold py-2.5 rounded-[10px] hover:opacity-95 transition-all cursor-pointer shadow-md shadow-primary/10"
                  >
                    View Stored Report
                  </button>
                )}
              </div>
            ) : storedReport && isReportFresh(storedReport.fetched_at) && !isExemptRole(userEmail, storedReport.name) ? (
              <div className="text-center py-4">
                <div className="mx-auto w-[44px] h-[44px] rounded-full bg-amber-50 flex items-center justify-center text-amber-500 mb-3">
                  <Lock className="w-[20px] h-[20px]" />
                </div>
                <h2 className="text-[18px] font-bold text-gray-800">Credit Report Fetch Locked</h2>
                <div className="my-4 p-4 rounded-[14px] bg-amber-50 border border-amber-220 text-amber-900 text-left">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[12.5px] leading-normal text-amber-700 font-semibold">
                        You have fetched your credit report recently (on {new Date(storedReport.fetched_at).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" })}).
                        To manage bureau API limits and cost, you can only fetch a fresh report once every 30 days.
                        You will be able to retrieve a fresh refresh on <strong>{getNextAvailableFetchDate(storedReport.fetched_at)}</strong>.
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReport(storedReport)}
                  className="w-full bg-primary text-white font-bold py-2.5 rounded-[10px] hover:opacity-95 transition-all cursor-pointer shadow-md shadow-primary/10"
                >
                  View Stored Report
                </button>
              </div>
            ) : (
              <>

                <div className="text-center mb-[24px]">
                  <div className="mx-auto w-[44px] h-[44px] rounded-full bg-primary/10 flex items-center justify-center text-primary mb-[10px]">
                    <Lock className="w-[20px] h-[20px]" />
                  </div>
                  <h2 className="text-[18px] font-bold text-gray-800">Check Your Official {formBureau === "experian" ? "Experian" : "CIBIL"} Score</h2>
                  <p className="text-[13px] text-gray-500 mt-[4px]">Retrieve your actual credit report securely from the bureau.</p>
                </div>

                {isFetching ? (
                  <div className="flex flex-col items-center justify-center py-[48px] gap-[16px]">
                    <div className="relative flex items-center justify-center">
                      <div className="h-[72px] w-[72px] animate-spin rounded-full border-4 border-primary border-t-transparent" />
                      <CreditCard className="w-[24px] h-[24px] text-primary absolute animate-bounce" />
                    </div>
                    <div className="text-center">
                      <p className="text-[14px] font-bold text-gray-700">Verifying Identity & PAN...</p>
                      <p className="text-[12px] text-gray-400 mt-[2px] animate-pulse">Retrieving encrypted credit data from {formBureau.toUpperCase()} bureau</p>
                    </div>
                  </div>
                ) : (
                  <TooltipProvider delayDuration={0}>
                    <form onSubmit={handleFetchReport} className="space-y-[18px]">
                      <div>
                        <label className="text-[12px] font-bold text-gray-700 uppercase block mb-[6px]">Full Name (as on PAN Card)</label>
                        <div className="relative">
                          <User className="absolute left-[12px] top-[10px] w-[16px] h-[16px] text-gray-400" />
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <input
                                type="text"
                                required
                                value={formName}
                                onChange={(e) => setFormName(e.target.value)}
                                placeholder="e.g. Rahul Sharma"
                                className="w-full pl-[36px] pr-[12px] py-[8px] border border-gray-300 rounded-[10px] text-[13px] focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                              />
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              sideOffset={10}
                              className="rounded-[12px] border border-gray-200 bg-white px-[10px] py-[6px] text-[11px] font-medium text-gray-700 shadow-[0_12px_30px_rgba(17,24,39,0.12)] animate-in fade-in-0 zoom-in-95"
                            >
                              Please fill out this field
                            </TooltipContent>
                          </Tooltip>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[16px]">
                        <div>
                          <label className="text-[12px] font-bold text-gray-700 uppercase block mb-[6px]">Mobile Number</label>
                          <div className="relative">
                            <Phone className="absolute left-[12px] top-[10px] w-[16px] h-[16px] text-gray-400" />
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <input
                                  type="tel"
                                  required
                                  value={formPhone}
                                  onChange={handlePhoneChange}
                                  placeholder="e.g. 9876543210"
                                  className="w-full pl-[36px] pr-[12px] py-[8px] border border-gray-300 rounded-[10px] text-[13px] focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                                />
                              </TooltipTrigger>
                              <TooltipContent
                                side="top"
                                sideOffset={10}
                                className="rounded-[12px] border border-gray-200 bg-white px-[10px] py-[6px] text-[11px] font-medium text-gray-700 shadow-[0_12px_30px_rgba(17,24,39,0.12)] animate-in fade-in-0 zoom-in-95"
                              >
                                Please fill out this field
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                        <div>
                          <label className="text-[12px] font-bold text-gray-700 uppercase block mb-[6px]">PAN Card Number <span className="text-rose-500">*</span></label>
                          <div className="relative">
                            <FileText className="absolute left-[12px] top-[10px] w-[16px] h-[16px] text-gray-400" />
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <input
                                  type="text"
                                  required
                                  value={formPan}
                                  onChange={handlePanChange}
                                  placeholder="e.g. AAAAA1111B"
                                  className="w-full pl-[36px] pr-[12px] py-[8px] border border-gray-300 rounded-[10px] text-[13px] uppercase focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                                />
                              </TooltipTrigger>
                              <TooltipContent
                                side="top"
                                sideOffset={10}
                                className="rounded-[12px] border border-gray-200 bg-white px-[10px] py-[6px] text-[11px] font-medium text-gray-700 shadow-[0_12px_30px_rgba(17,24,39,0.12)] animate-in fade-in-0 zoom-in-95"
                              >
                                PAN Card is mandatory
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col mb-[6px]">
                        <label className="text-[12px] font-bold text-gray-700 uppercase block mb-[6px]">Select Credit Bureau</label>
                        <div className="flex gap-[8px]">
                          <button
                            type="button"
                            onClick={() => setFormBureau("cibil")}
                            className={`flex-1 py-[8px] rounded-[10px] text-[13px] font-bold border transition-all cursor-pointer ${
                              formBureau === "cibil"
                                ? "bg-primary text-white border-primary shadow-sm"
                                : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                            }`}
                          >
                            CIBIL
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormBureau("experian")}
                            className={`flex-1 py-[8px] rounded-[10px] text-[13px] font-bold border transition-all cursor-pointer ${
                              formBureau === "experian"
                                ? "bg-primary text-white border-primary shadow-sm"
                                : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                            }`}
                          >
                            Experian
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start gap-[10px] my-[12px] text-left">
                        <input
                          type="checkbox"
                          id="cibil-privacy-policy"
                          checked={agreedToTerms}
                          onChange={(e) => setAgreedToTerms(e.target.checked)}
                          className="mt-[2px] h-[16px] w-[16px] rounded border-gray-300 text-primary focus:ring-primary cursor-pointer shrink-0"
                        />
                        <label htmlFor="cibil-privacy-policy" className="text-[11px] text-gray-500 leading-normal cursor-pointer select-none">
                          By logging in, you agree to the following{" "}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setActiveTermsTab("credit-consent");
                              setIsTermsModalOpen(true);
                            }}
                            className="text-primary font-bold hover:underline bg-transparent border-none p-0 cursor-pointer inline font-sans text-[11px]"
                          >
                            Credit Consent
                          </button>
                          ,{" "}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setActiveTermsTab("terms-of-use");
                              setIsTermsModalOpen(true);
                            }}
                            className="text-primary font-bold hover:underline bg-transparent border-none p-0 cursor-pointer inline font-sans text-[11px]"
                          >
                            Terms of Use
                          </button>
                          ,{" "}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setActiveTermsTab("privacy-policy");
                              setIsTermsModalOpen(true);
                            }}
                            className="text-primary font-bold hover:underline bg-transparent border-none p-0 cursor-pointer inline font-sans text-[11px]"
                          >
                            Privacy Policy
                          </button>
                          ,{" "}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setActiveTermsTab("dpdp-notice");
                              setIsTermsModalOpen(true);
                            }}
                            className="text-primary font-bold hover:underline bg-transparent border-none p-0 cursor-pointer inline font-sans text-[11px]"
                          >
                            DPDP Notice
                          </button>
                          {" "}and{" "}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setActiveTermsTab("data-retention");
                              setIsTermsModalOpen(true);
                            }}
                            className="text-primary font-bold hover:underline bg-transparent border-none p-0 cursor-pointer inline font-sans text-[11px]"
                          >
                            Data Retention Policy
                          </button>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={!agreedToTerms}
                        className={`w-full bg-primary text-white font-bold py-[10px] rounded-[10px] transition-all text-[13px] flex items-center justify-center gap-[8px] shadow-md ${agreedToTerms ? "hover:opacity-95 cursor-pointer" : "opacity-60 cursor-not-allowed"
                          }`}
                      >
                        <Sparkles className="w-[16px] h-[16px]" />
                        <span>Download CIBIL Credit Report</span>
                      </button>

                      {/* Encryption trust badge */}
                      <div className="flex items-center justify-center gap-[6px] text-[11px] text-gray-400 mt-[12px]">
                        <ShieldCheck className="w-[12px] h-[12px] text-emerald-500" />
                        <span>256-bit SSL encrypted connection. Your data remains strictly confidential.</span>
                      </div>
                    </form>
                  </TooltipProvider>
                )}
              </>
            )}
          </div>
        </div>
      ) : report.bureau?.toLowerCase() === "bsa_standalone" ? (
        // Render BSA Dashboard!
        <ErrorBoundary moduleName="BSA Analyzer Dashboard" resetKeys={[report?.id, userId]}>
          {(() => {
            const r = report as any;
            const bsaAnalysisData = r?.bsa_analysis || r?.bsa_json_data || (r?.report_data ? (r.report_data.bsa_analysis || r.report_data.bsa_json_data) : null);
            
            if (!bsaAnalysisData) {
              return (
                <div className="rounded-[20px] border border-gray-200 border-dashed bg-gray-50/30 p-8 flex flex-col items-center justify-center text-center min-h-[210px] gap-3">
                  <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-gray-400">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-[14px] font-bold text-gray-700">No Statement Data Found</h3>
                    <p className="text-[11.5px] text-gray-400 mt-1 max-w-[340px] leading-normal font-medium font-sans">
                      This standalone BSA enquiry record does not contain parsed statement metrics.
                    </p>
                  </div>
                </div>
              );
            }

            const session = getStoredAuthSession() as any;
            const isStaff = ["advisor", "admin", "employee", "manager", "system admin"].includes((session?.role || "").toLowerCase());
            const bsaPeriod = "";

            let bounceEventsCount = bsaAnalysisData.metrics?.bounce_events_count;
            if (bounceEventsCount === undefined || bounceEventsCount === null || bounceEventsCount === 0) {
              const bouncedData = bsaAnalysisData.raw_json_data?.bounced_transaction_data;
              if (bouncedData) {
                const txnsDict = bouncedData.trasactions || bouncedData.transactions;
                if (txnsDict) {
                  let count = 0;
                  for (const k in txnsDict) {
                    if (Array.isArray(txnsDict[k])) {
                      count += txnsDict[k].length;
                    }
                  }
                  if (count > 0) bounceEventsCount = count;
                }
                if (bounceEventsCount === undefined || bounceEventsCount === null || bounceEventsCount === 0) {
                  const summary = bouncedData.bounces_summary;
                  if (Array.isArray(summary)) {
                    const totalItem = summary.find((s: any) => s?.month === 'Total');
                    if (totalItem) {
                      bounceEventsCount = (
                        (totalItem.ecs_bounce?.count || 0) +
                        (totalItem.ach_bounce?.count || 0) +
                        (totalItem.cheque_inward_bounce?.count || 0) +
                        (totalItem.cheque_outward_bounce?.count || 0)
                      );
                    }
                  }
                }
              }
            }
            const finalBounceCount = bounceEventsCount || 0;

            // Recalculate Average Monthly Salary
            let calculatedSalary = 0;
            try {
              const salaryCredit = bsaAnalysisData.raw_json_data?.cam_analysis_data?.credits?.salary_credit || bsaAnalysisData.raw_json_data?.salary_credit || bsaAnalysisData.raw_json_data?.income_analysis?.salary_credit || bsaAnalysisData.raw_json_data?.user_info_and_summary_data?.salary_credit;
              let monthsCount = 6;
              const durationStr = bsaAnalysisData?.raw_json_data?.user_info_and_summary_data?.user_account_information?.account_statement_details?.statement_duration;
              if (durationStr && durationStr.includes('days')) {
                const days = parseInt(durationStr);
                monthsCount = Math.round(days / 30.44) || 1;
              } else if (bsaPeriod || bsaAnalysisData?.metrics?.statement_period) {
                const period = bsaPeriod || bsaAnalysisData?.metrics?.statement_period || "";
                const parts = period.split('to').map((s: string) => s.trim());
                if (parts.length === 2) {
                  const d1 = new Date(parts[0].split('-').reverse().join('-'));
                  const d2 = new Date(parts[1].split('-').reverse().join('-'));
                  if (!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
                    const diffTime = Math.abs(d2.getTime() - d1.getTime());
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    monthsCount = Math.round(diffDays / 30.44) || 1;
                  }
                }
              } else if (bsaAnalysisData?.months?.length) {
                monthsCount = bsaAnalysisData.months.length;
              }

              if (salaryCredit?.amount?.Total) {
                calculatedSalary = Math.round(salaryCredit.amount.Total / monthsCount);
              } else {
                calculatedSalary = bsaAnalysisData.metrics?.verified_monthly_salary || 
                                   bsaAnalysisData.raw_json_data?.user_info_and_summary_data?.insights?.key_insights?.income_insights?.total_income || 
                                   0;
              }
            } catch (e) {
              calculatedSalary = 0;
            }

            // Recalculate Average Monthly EMI
            let calculatedEmi = 0;
            try {
              const emiData = bsaAnalysisData.raw_json_data?.cam_analysis_data?.debits?.emi_and_loan;
              if (emiData?.amount?.Total && emiData?.count?.Total > 0) {
                calculatedEmi = Math.round(emiData.amount.Total / emiData.count.Total);
              } else {
                calculatedEmi = bsaAnalysisData.metrics?.total_existing_monthly_emi || 0;
              }
            } catch (e) {
              calculatedEmi = 0;
            }

            // Calculate FOIR
            let calculatedFoir = 0;
            if (calculatedSalary > 0) {
              calculatedFoir = (calculatedEmi / calculatedSalary) * 100;
            } else {
              try {
                let rawFoirVal = bsaAnalysisData.metrics?.foir;
                if (rawFoirVal === undefined || rawFoirVal === null) {
                  const findFoir = (obj: any): any => {
                    if (!obj || typeof obj !== 'object') return null;
                    if (obj.monthwise_foir_score?.amount?.Total !== undefined && !Number.isNaN(obj.monthwise_foir_score?.amount?.Total)) {
                      return obj.monthwise_foir_score.amount.Total;
                    }
                    for (const key in obj) {
                      const res = findFoir(obj[key]);
                      if (res !== null) return res;
                    }
                    return null;
                  };
                  if (bsaAnalysisData.raw_json_data) {
                    rawFoirVal = findFoir(bsaAnalysisData.raw_json_data);
                  }
                }
                if (rawFoirVal !== null && rawFoirVal !== undefined) {
                  calculatedFoir = parseFloat(rawFoirVal) || 0;
                }
              } catch (e) {}
            }

            return (
              <div className="flex flex-col gap-4 animate-fade-in w-full bg-transparent p-0">
                {/* Statement Verification / Bank details */}
                <div className="bg-white border border-gray-200 rounded-[16px] p-5 flex flex-col md:flex-row md:items-center md:justify-between shadow-xs gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-[10px] border border-gray-200 shadow-sm flex items-center justify-center bg-white shrink-0 overflow-hidden p-1 relative">
                      {(() => {
                        const bName = bsaAnalysisData?.bank_name || '';
                        const BANK_DOMAINS: Record<string, string> = {
                          "canara bank": "canarabank.com",
                          "hdfc bank": "hdfcbank.com",
                          "icici bank": "icicibank.com",
                          "sbi": "sbi.co.in",
                          "state bank of india": "sbi.co.in",
                          "axis bank": "axisbank.com",
                          "kotak mahindra bank": "kotak.com",
                          "yes bank": "yesbank.in",
                          "indusind bank": "indusind.com",
                          "punjab national bank": "pnbindia.in",
                          "pnb": "pnbindia.in",
                          "bank of baroda": "bankofbaroda.in",
                        };
                        const domain = BANK_DOMAINS[bName.toLowerCase().trim()];
                        if (domain) {
                          return (
                            <>
                              <div className="absolute inset-0 flex items-center justify-center text-indigo-200">
                                <Landmark className="h-5 w-5" />
                              </div>
                              <img 
                                src={`https://unavatar.io/${domain}?fallback=false`} 
                                alt={bName} 
                                className="w-full h-full object-contain relative z-10 bg-white" 
                                onError={(e) => { 
                                  e.currentTarget.style.display = 'none'; 
                                }} 
                              />
                            </>
                          );
                        }
                        return <Landmark className="h-5 w-5 text-indigo-600" />;
                      })()}
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-bold text-gray-900">{bsaAnalysisData?.bank_name || 'Unknown Bank'}</span>
                        <span className="text-[10px] bg-emerald-50 text-emerald-700 font-extrabold px-2 py-0.5 rounded-full border border-emerald-100 flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          Statement Verified
                        </span>
                      </div>
                      <span className="text-[11.5px] text-gray-500 font-semibold mt-0.5">
                        {bsaAnalysisData?.raw_json_data?.user_info_and_summary_data?.user_account_information?.bank_account_details?.account_type || 'Savings'} Account
                        {' • '}
                        {(() => {
                           const accStr = bsaAnalysisData?.raw_json_data?.user_info_and_summary_data?.user_account_information?.bank_account_details?.account_number;
                           return accStr ? 'XX' + String(accStr).slice(-4) : 'XX1234';
                        })()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 border-t md:border-t-0 md:border-l border-gray-150 pt-3 md:pt-0 md:pl-6">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Account Holder</span>
                      <span className="text-[12px] font-extrabold text-gray-800">
                        {bsaAnalysisData?.person_name || bsaAnalysisData?.raw_json_data?.user_info_and_summary_data?.user_account_information?.personal_details?.name || report?.name || 'Unknown'}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Statement Period</span>
                      <span className="text-[12px] font-extrabold text-gray-800">
                        {formatDateRange(bsaAnalysisData?.metrics?.statement_period || '')}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Duration</span>
                      <span className="text-[12px] font-extrabold text-gray-800">
                        {(() => {
                           const durationStr = bsaAnalysisData?.raw_json_data?.user_info_and_summary_data?.user_account_information?.account_statement_details?.statement_duration;
                           if (durationStr && durationStr.includes('days')) {
                             const days = parseInt(durationStr);
                             return `${Math.round(days / 30.44)} Months`;
                           }
                           return `${bsaAnalysisData?.months?.length || 6} Months`;
                        })()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Key Metrics Grid */}
                <div className="relative w-full overflow-visible">
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 relative z-10">
                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className="absolute top-[1px] bottom-[1px] left-[1px] w-1 bg-gradient-to-b from-emerald-400 to-emerald-600 rounded-l-[15px]" />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">Average Monthly Salary</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full left-0 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Average of all consistent incoming salary credits across the analyzed period.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className="text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight text-emerald-600">₹{calculatedSalary.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className="absolute top-[1px] bottom-[1px] left-[1px] w-1 bg-gradient-to-b from-indigo-400 to-indigo-600 rounded-l-[15px]" />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">Average Monthly Credit</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Total incoming funds (excluding internal transfers and loan disbursals) divided by the number of months.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className="text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight text-indigo-600">₹{
                        (() => {
                          try {
                            const creditsData = bsaAnalysisData.raw_json_data?.cam_analysis_data?.credits;
                            if (creditsData?.total_credit?.amount && creditsData?.loan_disbursed?.amount) {
                              const totalAmtDict = creditsData.total_credit.amount;
                              const loanAmtDict = creditsData.loan_disbursed.amount;
                              const months = Object.keys(totalAmtDict).filter(k => k.toLowerCase() !== 'total');
                              if (months.length > 0) {
                                let sum = 0;
                                months.forEach(m => {
                                  sum += Math.max(0, (totalAmtDict[m] || 0) - (loanAmtDict[m] || 0));
                                });
                                return Math.round(sum / months.length).toLocaleString('en-IN');
                              }
                            }
                            return (bsaAnalysisData.monthly_credits?.amount?.length > 0 
                              ? Math.round(bsaAnalysisData.monthly_credits.amount.reduce((a: number, b: number) => a + b, 0) / bsaAnalysisData.monthly_credits.amount.length)
                              : 0).toLocaleString('en-IN');
                          } catch(e) { return '0'; }
                        })()
                      }</span>
                    </div>

                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className="absolute top-[1px] bottom-[1px] left-[1px] w-1 bg-gradient-to-b from-amber-400 to-amber-600 rounded-l-[15px]" />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">Average Monthly EMI</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Average of all identified EMI and loan repayment transaction amounts.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className="text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight text-amber-600">₹{calculatedEmi.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className="absolute top-[1px] bottom-[1px] left-[1px] w-1 bg-gradient-to-b from-blue-400 to-blue-600 rounded-l-[15px]" />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">Average Monthly Balance</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">The average end-of-day bank balance maintained throughout the statement period.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className="text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight text-blue-600">₹{
                        (bsaAnalysisData.metrics?.average_monthly_balance || 
                        bsaAnalysisData.raw_json_data?.user_info_and_summary_data?.financial_summary?.abb_summary?.abb_last_30_days || 
                        0).toLocaleString('en-IN')
                      }</span>
                    </div>

                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className={`absolute top-[1px] bottom-[1px] left-[1px] w-1 rounded-l-[15px] ${finalBounceCount > 0 ? 'bg-gradient-to-b from-rose-400 to-rose-600' : 'bg-gradient-to-b from-emerald-400 to-emerald-600'}`} />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">Bounce Events</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Number of returned inward cheques or failed auto-debits (NACH/ECS) due to insufficient funds.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className={`text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight ${finalBounceCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {finalBounceCount}
                      </span>
                    </div>

                    <div className="border border-white/75 rounded-[16px] p-3 xl:p-4 shadow-[0_8px_32px_rgba(31,41,55,0.03)] hover:shadow-[0_16px_48px_rgba(99,102,241,0.08)] transition-all duration-300 flex flex-col justify-between gap-1.5 h-full relative bg-white/75 backdrop-blur-[16px]">
                      <div className="absolute top-[1px] bottom-[1px] left-[1px] w-1 bg-gradient-to-b from-fuchsia-400 to-fuchsia-600 rounded-l-[15px]" />
                      <div className="flex items-start justify-between gap-1.5 w-full">
                        <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider leading-snug">FOIR</span>
                        <div className="group shrink-0">
                          <Info className="h-3.5 w-3.5 text-gray-400 group-hover:text-gray-600 transition-colors cursor-help" />
                          <div className="absolute bottom-full right-0 mb-2 w-[220px] z-50 pointer-events-none opacity-0 invisible translate-y-2 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-24 bg-[radial-gradient(ellipse,rgba(99,102,241,0.6)_0%,rgba(99,102,241,0)_70%)] rounded-full -z-10" />
                            <div className="relative w-full p-3.5 shadow-xl rounded-[16px]">
                              <div className="absolute inset-0 rounded-[16px] border border-white/20 bg-slate-900/40 backdrop-blur-xl transform-gpu -z-10" style={{ backdropFilter: 'blur(20px)' }} />
                              <p className="relative z-10 text-white text-[11px] font-medium leading-[1.6] normal-case tracking-wide text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Fixed Obligation to Income Ratio. Calculated as (Total EMIs ÷ Net Salary) × 100. Lower is better.</p>
                            </div>
                          </div>
                        </div>
                      </div>
                      <span className="text-[15px] xs:text-[16px] xl:text-[18px] font-extrabold tracking-tight text-fuchsia-600">{calculatedFoir.toFixed(2)}%</span>
                    </div>
                  </div>
                </div>

                {/* Alerts */}
                <div className="flex flex-col gap-3">
                  {finalBounceCount > 0 && (
                    <div className="bg-rose-50 border border-rose-200 rounded-[12px] p-4 flex items-start gap-3 shadow-sm">
                      <AlertTriangle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
                      <div className="flex flex-col gap-1">
                        <span className="text-[13px] font-bold text-rose-800">Cheque/EMI Bounces Detected</span>
                        <span className="text-[11.5px] text-rose-600 leading-snug font-medium">
                          We detected {finalBounceCount} bounce events in the last 6 months. This negatively impacts creditworthiness and loan eligibility.
                        </span>
                      </div>
                    </div>
                  )}

                  {(() => {
                    if (calculatedFoir > 0) {
                      const numericFoir = calculatedFoir;
                      if (!Number.isNaN(numericFoir)) {
                        const displayFoir = numericFoir.toFixed(2);
                        if (numericFoir > 70) {
                          return (
                            <div className="bg-rose-100 border border-rose-300 rounded-[12px] p-4 flex items-start gap-3 shadow-sm">
                              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-1">
                                <span className="text-[13px] font-bold text-rose-900">Extremely High FOIR ({displayFoir}%)</span>
                                <span className="text-[11.5px] text-rose-700 leading-snug font-medium">
                                  You are highly over-leveraged. Standard loans will likely be rejected outright. Focus on debt consolidation or clearing existing EMIs before applying for new credit.
                                </span>
                              </div>
                            </div>
                          );
                        } else if (numericFoir > 65) {
                          return (
                            <div className="bg-red-50 border border-red-200 rounded-[12px] p-4 flex items-start gap-3 shadow-sm">
                              <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-1">
                                <span className="text-[13px] font-bold text-red-800">Critical FOIR Warning ({displayFoir}%)</span>
                                <span className="text-[11.5px] text-red-600 leading-snug font-medium">
                                  This is critically high. Most lenders cap FOIR at 60-65%. Approval chances are severely restricted without a strong co-applicant or collateral.
                                </span>
                              </div>
                            </div>
                          );
                        } else if (numericFoir > 50) {
                          return (
                            <div className="bg-orange-50 border border-orange-200 rounded-[12px] p-4 flex items-start gap-3 shadow-sm">
                              <AlertTriangle className="h-5 w-5 text-orange-500 shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-1">
                                <span className="text-[13px] font-bold text-orange-800">High FOIR Warning ({displayFoir}%)</span>
                                <span className="text-[11.5px] text-orange-700 leading-snug font-medium">
                                  A FOIR above 50% indicates a high debt burden. This may reduce the chances of loan approval or result in higher interest rates.
                                </span>
                              </div>
                            </div>
                          );
                        } else if (numericFoir > 30) {
                          return (
                            <div className="bg-amber-50 border border-amber-200 rounded-[12px] p-4 flex items-start gap-3 shadow-sm">
                              <Info className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-1">
                                <span className="text-[13px] font-bold text-amber-800">Moderate FOIR ({displayFoir}%)</span>
                                <span className="text-[11.5px] text-amber-700 leading-snug font-medium">
                                  This is a moderate debt level. You still have room for additional credit, but banks will start analyzing your surplus income closer.
                                </span>
                              </div>
                            </div>
                          );
                        }
                      }
                    }
                    return null;
                  })()}
                </div>

                {/* Charts */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="bg-white border border-gray-100 rounded-[20px] p-5 shadow-sm flex flex-col gap-4">
                    <h4 className="text-[13px] font-bold text-black uppercase tracking-wider">Monthly Inflow Trend</h4>
                    <div className="h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={(() => {
                          if (!bsaAnalysisData?.months) return [];
                          const totalAmtDict = bsaAnalysisData.raw_json_data?.cam_analysis_data?.credits?.total_credit?.amount;
                          const loanAmtDict = bsaAnalysisData.raw_json_data?.cam_analysis_data?.credits?.loan_disbursed?.amount;
                          return bsaAnalysisData.months.map((month: string, i: number) => {
                            let inflows = bsaAnalysisData.monthly_credits?.amount?.[i] || 0;
                            if (totalAmtDict && loanAmtDict && totalAmtDict[month] !== undefined) {
                              inflows = Math.max(0, (totalAmtDict[month] || 0) - (loanAmtDict[month] || 0));
                            }
                            return { month, inflows };
                          });
                        })()}>
                          <defs>
                            <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#6366f1" stopOpacity={1} />
                              <stop offset="100%" stopColor="#4f46e5" stopOpacity={0.8} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#000000', fontWeight: 500 }} angle={-45} textAnchor="end" interval={0} height={45} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#000000', fontWeight: 500 }} tickFormatter={(val) => `₹${val/1000}k`} width={35} />
                          <RechartsTooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: '12px', border: 'none', fontSize: '12px', fontWeight: 600, color: '#1e293b' }} formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'Inflows']} />
                          <Bar dataKey="inflows" fill="url(#barGradient)" radius={[6, 6, 0, 0]} maxBarSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-100 rounded-[20px] p-5 shadow-sm flex flex-col gap-4">
                    <h4 className="text-[13px] font-bold text-black uppercase tracking-wider">Average Bank Balance</h4>
                    <div className="h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={bsaAnalysisData?.months?.map((month: string, i: number) => {
                          let avgEodObj = null;
                          const findAvg = (obj: any): any => {
                            if (!obj || typeof obj !== 'object') return null;
                            if (obj.average_eod_balance?.amount && obj.average_eod_balance?.amount[month] !== undefined) return obj.average_eod_balance.amount;
                            for (const key in obj) {
                              const res = findAvg(obj[key]);
                              if (res) return res;
                            }
                            return null;
                          };
                          if (bsaAnalysisData?.raw_json_data) {
                            avgEodObj = findAvg(bsaAnalysisData.raw_json_data);
                          }
                          const balance = (avgEodObj && avgEodObj[month]) || bsaAnalysisData.daily_balances?.["15th"]?.[i] || bsaAnalysisData.metrics?.average_monthly_balance || 0;
                          return { month, balance };
                        }) || []}>
                          <defs>
                            <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#000000', fontWeight: 500 }} angle={-45} textAnchor="end" interval={0} height={45} padding={{ left: 20, right: 20 }} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#000000', fontWeight: 500 }} tickFormatter={(val) => `₹${val/1000}k`} width={35} />
                          <RechartsTooltip contentStyle={{ borderRadius: '12px', border: 'none', fontSize: '12px', fontWeight: 600, color: '#1e293b' }} formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'Avg Balance']} />
                          <Area type="monotone" dataKey="balance" stroke="#0ea5e9" strokeWidth={3} fillOpacity={1} fill="url(#areaGradient)" dot={{ r: 4, fill: '#0ea5e9', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6, fill: '#0ea5e9', stroke: '#fff', strokeWidth: 2 }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Expanded EOD Balance View */}
                {bsaAnalysisData.daily_balances && Object.keys(bsaAnalysisData.daily_balances).length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-[16px] p-5 shadow-sm flex flex-col gap-4 overflow-x-auto">
                    <h4 className="text-[13px] font-extrabold text-gray-800">Expanded EOD Balance View</h4>
                    <table className="w-full text-left border-collapse min-w-[500px]">
                      <thead>
                        <tr>
                          <th className="py-2.5 px-3 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wide bg-gray-50/50">EOD Date</th>
                          {bsaAnalysisData.months?.map((m: string) => (
                            <th key={m} className="py-2.5 px-3 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wide text-right bg-gray-50/50">{m}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {['5th', '10th', '15th', '20th', '25th', '30th'].map((day) => (
                          <tr key={day} className="hover:bg-gray-50 transition-colors">
                            <td className="py-2.5 px-3 border-b border-gray-50 text-[12px] font-bold text-gray-700">{day}</td>
                            {bsaAnalysisData.months?.map((m: string, i: number) => {
                              const bal = bsaAnalysisData.daily_balances[day]?.[i];
                              return (
                                <td key={m} className="py-2.5 px-3 border-b border-gray-50 text-[12px] font-medium text-gray-700 text-right">
                                  {bal !== undefined && bal !== null ? `₹${bal.toLocaleString('en-IN')}` : '-'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Actions Excel Download inside Modal */}
                {bsaAnalysisData.excel_report_url && (isStaff || isExemptRole(userEmail, report?.name)) && (
                  <div className="flex flex-col gap-2 mt-2">
                    <a 
                      href={bsaAnalysisData.excel_report_url} 
                      target="_blank" 
                      rel="noreferrer"
                      className="w-full bg-white border border-indigo-200 text-indigo-700 font-bold py-3.5 rounded-[14px] hover:bg-indigo-50 hover:border-indigo-300 transition-all text-[13px] flex items-center justify-center gap-2 shadow-sm cibil-print-hide"
                    >
                      <Download className="w-[16px] h-[16px]" />
                      Download Detailed BSA Excel Report
                    </a>
                  </div>
                )}
              </div>
            );
          })()}
        </ErrorBoundary>
      ) : (
        // State B: CIBIL Report Dashboard + Loan Toolkit
        <ErrorBoundary moduleName="CIBIL Analyzer Dashboard" resetKeys={[report?.id, userId]}>
          <div className="space-y-[24px]">
            {alreadyFetchedNotice && (
              <div className="rounded-[14px] border border-blue-200 bg-blue-50 px-4 py-3 text-blue-900 flex items-center gap-2.5 shadow-xs">
                <Info className="w-[18px] h-[18px] text-blue-600 shrink-0" />
                <div className="text-[12.5px] font-medium">
                  <strong className="font-bold">Already Fetched (30-Day Lock):</strong>{" "}
                  Previously fetched by <strong>{alreadyFetchedNotice.fetchedBy}</strong>
                  {alreadyFetchedNotice.fetchedAt ? <> on <strong>{alreadyFetchedNotice.fetchedAt}</strong></> : null}. Showing saved report
                  {alreadyFetchedNotice.nextAvailable ? <> (next fresh fetch available on <strong>{alreadyFetchedNotice.nextAvailable}</strong>)</> : null}.
                </div>
              </div>
            )}
            {/* CIBIL Score Summary card */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-[20px]">

              {/* Score Gauge Card */}
              <div className="lg:col-span-1 rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm flex flex-col items-center justify-center text-center relative overflow-hidden">
                <div className="flex justify-between items-center w-full mb-3 shrink-0">
                  <h3 className="text-[12px] font-bold text-gray-400 uppercase tracking-[0.8px]">Credit Score Bureau</h3>
                  {(() => {
                    const fresh = isReportFresh(report?.fetched_at);
                    const exempt = isExemptRole(userEmail, report?.name);

                    if (report?.already_fetched || (fresh && !exempt)) {
                      const nextDate = getNextAvailableFetchDate(report?.fetched_at);
                      if (nextDate) {
                        return (
                          <span className="text-[9.5px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-[5px] font-semibold font-sans" title={`Next fresh fetch available on ${nextDate}`}>
                            Next update: {nextDate}
                          </span>
                        );
                      }
                    }
                    return null;
                  })()}
                </div>

                {/* SVG circular gauge */}
                <div className="relative w-[180px] h-[180px] flex items-center justify-center">
                  <svg className="w-full h-full transform -rotate-90">
                    {/* Background Circle */}
                    <circle
                      cx="90"
                      cy="90"
                      r={scoreGauge.radius}
                      stroke="#f3f4f6"
                      strokeWidth="10"
                      fill="transparent"
                    />
                    {/* Foreground Score Ring */}
                    <circle
                      cx="90"
                      cy="90"
                      r={scoreGauge.radius}
                      stroke={scoreTheme.fill}
                      strokeWidth="10"
                      fill="transparent"
                      strokeDasharray={scoreGauge.dashArray}
                      strokeDashoffset={scoreGauge.dashOffset}
                      strokeLinecap="round"
                      className="transition-all duration-1000 ease-out"
                    />
                  </svg>

                  {/* Score details centered */}
                  <div className="absolute flex flex-col items-center justify-center">
                    <span className="text-[36px] font-black text-gray-800 leading-none">
                      {report.bureau?.toLowerCase() === "bsa_standalone" ? "N/A" : report.score}
                    </span>
                    <span className={`text-[13px] font-bold mt-[6px] px-[12px] py-[3px] rounded-[20px] ${scoreTheme.bg} ${scoreTheme.color} border ${scoreTheme.border}`}>
                      {report.bureau?.toLowerCase() === "bsa_standalone" ? "BSA" : report.band}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-gray-400 mt-[12px]">PAN: {report.pan} | Phone: {report.phone}</p>
                <p className="text-[10px] text-gray-400 mt-[2px]">Fetched at {formatFetchedDateTime(report.fetched_at)}</p>
                {/* PDF Download & Official Report Actions */}
                <button
                  type="button"
                  onClick={handleDownloadBureauReport}
                  disabled={isGeneratingBureauPDF}
                  className="mt-[14px] flex items-center justify-center gap-[6px] bg-emerald-500 hover:bg-emerald-600 text-white text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm transition-all cursor-pointer w-full disabled:opacity-60 disabled:cursor-not-allowed border-none cibil-print-hide"
                >
                  <FileText className="w-[14px] h-[14px]" />
                  <span>
                    {isGeneratingBureauPDF
                      ? ((report.bureau || formBureau || "").toLowerCase() === "experian" ? "Generating Official PDF..." : "Downloading PDF...")
                      : (report.pdf_url && !report.pdf_url.toLowerCase().split("?")[0].endsWith(".pdf") && !report.pdf_url.includes(".pdf?") && (report.bureau || "").toLowerCase() !== "experian"
                        ? "View Official CIBIL Report ↗"
                        : "Download PDF Report")}
                  </span>
                </button>

                {!bsaVerified && (
                  <div className="mt-2.5 w-full relative cibil-print-hide">
                    <Lock className="absolute left-2.5 top-2 w-3.5 h-3.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Statement Password (if any)"
                      value={bsaPassword}
                      onChange={(e) => setBsaPassword(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-[10px] text-[11px] font-medium text-gray-700 focus:outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400"
                      disabled={bsaUploading || bsaVerified}
                    />
                  </div>
                )}

                {bsaVerified ? (
                  <div className="mt-[8px] flex items-center justify-center gap-[6px] text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm w-full cibil-print-hide bg-emerald-50 text-emerald-600 border border-emerald-200">
                    <ShieldCheck className="w-[14px] h-[14px] shrink-0" />
                    <span>Bank Statement Ready ✓</span>
                  </div>
                ) : selectedBsaFile ? (
                  <div className="mt-[8px] flex flex-col gap-2 w-full cibil-print-hide">
                    <div className="flex items-center justify-between px-3 py-2 bg-indigo-50 border border-indigo-100 rounded-lg text-xs">
                      <span className="font-medium text-indigo-700 truncate">{selectedBsaFile.name}</span>
                      <button onClick={() => setSelectedBsaFile(null)} className="text-indigo-400 hover:text-indigo-600 ml-2 font-bold p-1" disabled={bsaUploading}>✕</button>
                    </div>
                    <button
                      onClick={submitBsaAnalysis}
                      disabled={bsaUploading}
                      className={`flex items-center justify-center gap-[6px] text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm transition-all w-full ${bsaUploading ? 'bg-indigo-400 text-white cursor-wait' : 'bg-indigo-600 hover:bg-indigo-700 text-white'}`}
                    >
                      {bsaUploading ? (
                        <span>Analyzing Bank Statement...</span>
                      ) : (
                        <>
                          <FileText className="w-[14px] h-[14px] shrink-0" />
                          <span>Start Bank Statement Analysis</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <label className="mt-[8px] flex items-center justify-center gap-[6px] text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm transition-all cursor-pointer w-full cibil-print-hide bg-indigo-50 text-indigo-600 hover:bg-indigo-100 border border-indigo-200">
                    <FileText className="w-[14px] h-[14px] shrink-0" />
                    <span>Upload Bank Statement</span>
                    <input
                      type="file"
                      accept=".pdf,.xls,.xlsx,.csv"
                      className="hidden"
                      onChange={handleFileSelect}
                      disabled={bsaUploading}
                    />
                  </label>
                )}
                {bsaError && (
                  <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-100 flex items-start gap-2 text-rose-700 text-left w-full shadow-xs">
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
                    <div className="flex-1 text-[10.5px] leading-relaxed">
                      <span className="font-semibold text-rose-800">Error:</span>{" "}
                      {(() => {
                        if (bsaError.includes("{")) {
                          const parts = bsaError.split("{");
                          const prefix = parts[0].trim();
                          const jsonStr = "{" + parts.slice(1).join("{");
                          try {
                            const parsed = JSON.parse(jsonStr);
                            const errMsg = parsed.message || parsed.detail || "Details in JSON log below";
                            return (
                              <>
                                <span>{prefix.replace("Here is exactly what FinEye sent back:", "")}</span>
                                <div className="mt-1 font-semibold text-rose-900">
                                  Reason: {errMsg}
                                </div>
                                <details className="mt-1.5 cursor-pointer">
                                  <summary className="text-[9.5px] font-bold text-rose-500 hover:text-rose-600 select-none">
                                    View details
                                  </summary>
                                  <pre className="mt-1 bg-white/70 p-1.5 rounded border border-rose-100/80 overflow-x-auto font-mono text-[8.5px] text-rose-600 leading-normal max-h-[80px]">
                                    {JSON.stringify(parsed, null, 2)}
                                  </pre>
                                </details>
                              </>
                            );
                          } catch (e) {
                            return <span>{bsaError}</span>;
                          }
                        }
                        return <span>{bsaError}</span>;
                      })()}
                    </div>
                  </div>
                )}

                {bsaExcelUrl && (isExemptRole(userEmail, report?.name) || isEmployeeId) && (
                  <a
                    href={bsaExcelUrl}
                    download
                    className="mt-[8px] flex items-center justify-center gap-[6px] bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-200 text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm transition-all cursor-pointer w-full cibil-print-hide"
                  >
                    <FileText className="w-[14px] h-[14px] shrink-0" />
                    <span>Download Excel Report 📥</span>
                  </a>
                )}

                <button
                  onClick={handleGenerateCAM}
                  disabled={isGeneratingCAM}
                  className="mt-[8px] flex items-center justify-center gap-[6px] bg-indigo-600 hover:bg-indigo-700 text-white text-[12px] font-bold px-[16px] py-[8px] rounded-[10px] shadow-sm transition-all cursor-pointer w-full disabled:opacity-50 disabled:cursor-not-allowed cibil-print-hide"
                >
                  <FileText className="w-[14px] h-[14px]" />
                  <span>{isGeneratingCAM ? "Generating CAM..." : "Generate CAM Report 📊"}</span>
                </button>
              </div>

              {/* Core Factors Card */}
              <div className="lg:col-span-2 rounded-[20px] border border-gray-200 bg-white p-[24px] shadow-sm flex flex-col">
                <h3 className="text-[14px] font-extrabold text-[#1e293b] uppercase tracking-[1px] mb-[24px]">Key Credit Impact Factors</h3>

                <table className="w-full border-collapse">
                  <colgroup>
                    <col style={{ width: '45%' }} />
                    <col style={{ width: '35%' }} />
                    <col style={{ width: '20%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="text-left text-[#64748b] font-medium text-[12px] pb-[12px]">Factor</th>
                      <th className="text-left text-[#64748b] font-medium text-[12px] pb-[12px]">Your Status</th>
                      <th className="text-right text-[#64748b] font-medium text-[12px] pb-[12px]">Impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Row 1: Payment History */}
                    <tr className="border-b border-gray-100 border-dashed">
                      <td className="py-[14px] pr-[8px]">
                        <div className="flex items-center gap-[14px]">
                          <div className="w-[44px] h-[44px] rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center shrink-0">
                            <CalendarCheck className="w-[20px] h-[20px]" />
                          </div>
                          <div>
                            <div className="font-extrabold text-[#1e293b] text-[13.5px]">Payment History</div>
                            <div className="text-[#64748b] text-[11.5px] font-medium mt-[3px]">On-time payments</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-[14px] pr-[24px]">
                        <div className="font-extrabold text-[#1e293b] text-[13.5px] mb-[8px]">{report.metrics.payment_on_time_pct}%</div>
                        <div className="w-full h-[6px] bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${report.metrics.payment_on_time_pct}%` }} />
                        </div>
                      </td>
                      <td className="py-[14px] text-right">
                        {report.metrics.payment_on_time_pct >= 95 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-emerald-50 text-emerald-600">Excellent</span>
                        ) : report.metrics.payment_on_time_pct >= 90 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-blue-50 text-blue-600">Good</span>
                        ) : (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-red-50 text-red-600">Poor</span>
                        )}
                      </td>
                    </tr>

                    {/* Row 2: Credit Utilization */}
                    <tr className="border-b border-gray-100 border-dashed">
                      <td className="py-[14px] pr-[8px]">
                        <div className="flex items-center gap-[14px]">
                          <div className="w-[44px] h-[44px] rounded-full bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
                            <PieChart className="w-[20px] h-[20px]" />
                          </div>
                          <div>
                            <div className="font-extrabold text-[#1e293b] text-[13.5px]">Credit Utilization</div>
                            <div className="text-[#64748b] text-[11.5px] font-medium mt-[3px]">Of credit limit utilized</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-[14px] pr-[24px]">
                        <div className="font-extrabold text-[#1e293b] text-[13.5px] mb-[8px]">{report.metrics.credit_utilization_pct}%</div>
                        <div className="w-full h-[6px] bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${Math.min(report.metrics.credit_utilization_pct, 100)}%` }} />
                        </div>
                      </td>
                      <td className="py-[14px] text-right">
                        {report.metrics.credit_utilization_pct <= 30 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-emerald-50 text-emerald-600">Excellent</span>
                        ) : report.metrics.credit_utilization_pct <= 50 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-blue-50 text-blue-600">Good</span>
                        ) : (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-red-50 text-red-600">Poor</span>
                        )}
                      </td>
                    </tr>

                    {/* Row 3: Credit Age */}
                    <tr className="border-b border-gray-100 border-dashed">
                      <td className="py-[14px] pr-[8px]">
                        <div className="flex items-center gap-[14px]">
                          <div className="w-[44px] h-[44px] rounded-full bg-blue-50 text-blue-500 flex items-center justify-center shrink-0">
                            <Hourglass className="w-[20px] h-[20px]" />
                          </div>
                          <div>
                            <div className="font-extrabold text-[#1e293b] text-[13.5px]">Credit Age</div>
                            <div className="text-[#64748b] text-[11.5px] font-medium mt-[3px]">Credit history length</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-[14px] pr-[24px]">
                        <div className="font-extrabold text-[#1e293b] text-[13.5px] mb-[8px]">{report.metrics.credit_history_age_years} years</div>
                        <div className="w-full h-[6px] bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${Math.min((report.metrics.credit_history_age_years / 10) * 100, 100)}%` }} />
                        </div>
                      </td>
                      <td className="py-[14px] text-right">
                        {report.metrics.credit_history_age_years >= 5 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-emerald-50 text-emerald-600">Excellent</span>
                        ) : report.metrics.credit_history_age_years >= 3 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-blue-50 text-blue-600">Good</span>
                        ) : (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-red-50 text-red-600">Poor</span>
                        )}
                      </td>
                    </tr>

                    {/* Row 4: Recent Enquiries */}
                    <tr>
                      <td className="py-[14px] pr-[8px]">
                        <div className="flex items-center gap-[14px]">
                          <div className="w-[44px] h-[44px] rounded-full bg-violet-50 text-violet-500 flex items-center justify-center shrink-0">
                            <Search className="w-[20px] h-[20px]" />
                          </div>
                          <div>
                            <div className="font-extrabold text-[#1e293b] text-[13.5px]">Recent Enquiries</div>
                            <div className="text-[#64748b] text-[11.5px] font-medium mt-[3px]">Bureau queries (3M)</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-[14px] pr-[24px]">
                        <div className="font-extrabold text-[#1e293b] text-[13.5px] mb-[8px]">{report.metrics.enquiries_l3m}</div>
                        <div className="w-full h-[6px] bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-violet-500 rounded-full" style={{ width: `${report.metrics.enquiries_l3m === 0 ? 0 : Math.min((report.metrics.enquiries_l3m / 5) * 100, 100)}%` }} />
                        </div>
                      </td>
                      <td className="py-[14px] text-right">
                        {report.metrics.enquiries_l3m <= 1 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-emerald-50 text-emerald-600">Excellent</span>
                        ) : report.metrics.enquiries_l3m <= 2 ? (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-blue-50 text-blue-600">Good</span>
                        ) : (
                          <span className="inline-block px-[14px] py-[6px] rounded-full text-[11.5px] font-extrabold bg-red-50 text-red-600">Poor</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="mt-[24px] bg-[#f8fafc] border border-gray-100 rounded-[12px] p-[16px] flex items-start gap-[12px]">
                  <Info className="w-[20px] h-[20px] text-blue-500 shrink-0 mt-[1px]" />
                  <span className="text-[12.5px] font-semibold text-gray-500 leading-relaxed">
                    The CIBIL score is computed from your payment history (35%), credit utilization (30%), history age (15%), and credit mix/recent inquiries (20%).
                  </span>
                </div>
              </div>
            </div>

            {/* Credit Toolkit Navigation Tabs */}
            <div className="border-b border-gray-200 cibil-print-hide">
              <nav className="flex space-x-[8px] overflow-x-auto pb-[2px]">
                <TabButton active={activeTab === "report"} onClick={() => setActiveTab("report")} icon={<FileText className="w-[14px] h-[14px]" />} label="Credit Report" />
                <TabButton active={activeTab === "emi"} onClick={() => setActiveTab("emi")} icon={<Calculator className="w-[14px] h-[14px]" />} label="EMI Calculator" />
                <TabButton active={activeTab === "eligibility"} onClick={() => setActiveTab("eligibility")} icon={<CheckCircle2 className="w-[14px] h-[14px]" />} label="Eligibility Check" />
                <TabButton active={activeTab === "compare"} onClick={() => setActiveTab("compare")} icon={<Scale className="w-[14px] h-[14px]" />} label="Compare Loans" />
                <TabButton active={activeTab === "prepayment"} onClick={() => setActiveTab("prepayment")} icon={<Coins className="w-[14px] h-[14px]" />} label="Prepayment Planner" />
              </nav>
            </div>

            {/* TAB CONTENTS */}
            <div className="min-h-[300px]">

              {/* Tab 1: Credit Report & Tips */}
              {activeTab === "report" && (() => {
                // Compute open accounts grouped by display category
                const closedCount = (report.accounts || []).length - openAccounts.length;

                const CATEGORY_DEFS: { key: string; label: string; short: string; color: string; bg: string; border: string }[] = [
                  { key: "Credit Card", label: "Credit Card", short: "CC", color: "text-violet-700", bg: "bg-violet-50", border: "border-violet-200" },
                  { key: "Personal Loan", label: "Personal Loan", short: "PL", color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200" },
                  { key: "Business Loan", label: "Business Loan", short: "BL", color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-200" },
                  { key: "Auto Loan", label: "Auto / Vehicle", short: "AL", color: "text-amber-700", bg: "bg-amber-50", border: "border-amber-200" },
                  { key: "Overdraft", label: "Overdraft", short: "OD", color: "text-rose-700", bg: "bg-rose-50", border: "border-rose-200" },
                  { key: "Professional Loan", label: "Professional Loan", short: "PrL", color: "text-teal-700", bg: "bg-teal-50", border: "border-teal-200" },
                  { key: "Housing Loan", label: "Housing Loan", short: "HL", color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
                  { key: "Consumer Loan", label: "Consumer Loan", short: "CL", color: "text-orange-700", bg: "bg-orange-50", border: "border-orange-200" },
                  { key: "Other", label: "Other Loans", short: "OL", color: "text-gray-700", bg: "bg-gray-100", border: "border-gray-300" },
                ];

                const categoryKey = (type: string): string => {
                  const t = type.toLowerCase();
                  if (t.includes("credit card")) return "Credit Card";
                  if (t.includes("personal loan")) return "Personal Loan";
                  if (t.includes("business loan")) return "Business Loan";
                  if (t.includes("auto") || t.includes("vehicle") || t.includes("two wheeler")) return "Auto Loan";
                  if (t.includes("overdraft")) return "Overdraft";
                  if (t.includes("professional")) return "Professional Loan";
                  if (t.includes("housing") || t.includes("home loan")) return "Housing Loan";
                  if (t.includes("consumer")) return "Consumer Loan";
                  return "Other";
                };

                const categoryCounts: Record<string, number> = {};
                const categoryAccounts: Record<string, typeof openAccounts> = {};
                for (const acc of openAccounts) {
                  const k = categoryKey(acc.type);
                  categoryCounts[k] = (categoryCounts[k] || 0) + 1;
                  if (!categoryAccounts[k]) categoryAccounts[k] = [];
                  categoryAccounts[k].push(acc);
                }

                const filteredAccounts = activeAccountFilter ? (categoryAccounts[activeAccountFilter] || []) : openAccounts;

                return (
                  <div className="space-y-[20px]">

                    {/* ── Bureau Open Accounts Summary Table ── */}
                    <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm">
                      <div className="flex items-center justify-between mb-[14px]">
                        <div>
                          <h3 className="text-[13px] font-bold text-gray-800">Bureau Open Accounts Summary</h3>
                          <p className="text-[11px] text-gray-400 mt-[1px]">
                            {openAccounts.length} open · {closedCount} closed · {(report.accounts || []).length} total accounts on file
                          </p>
                        </div>
                      </div>

                      {/* Category chips / filter row */}
                      <div className="flex flex-wrap gap-[8px] mb-[16px] cibil-print-hide">
                        <button
                          onClick={() => setActiveAccountFilter(null)}
                          className={`px-[12px] py-[5px] rounded-[10px] text-[11px] font-bold border transition-all cursor-pointer ${activeAccountFilter === null
                              ? "bg-primary text-white border-primary shadow-sm"
                              : "bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100"
                            }`}
                        >
                          All Open ({openAccounts.length})
                        </button>
                        {CATEGORY_DEFS.filter(def => (categoryCounts[def.key] || 0) > 0).map(def => (
                          <button
                            key={def.key}
                            onClick={() => setActiveAccountFilter(activeAccountFilter === def.key ? null : def.key)}
                            className={`px-[12px] py-[5px] rounded-[10px] text-[11px] font-bold border transition-all cursor-pointer ${activeAccountFilter === def.key
                                ? `${def.bg} ${def.color} ${def.border} shadow-sm`
                                : "bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100"
                              }`}
                          >
                            {def.label} ({categoryCounts[def.key] || 0})
                          </button>
                        ))}
                      </div>

                      {/* Summary grid table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-[12px] border-collapse">
                          <thead>
                            <tr className="bg-gray-50 border-y border-gray-100">
                              <th className="text-left px-[12px] py-[8px] font-bold text-gray-500 text-[11px] uppercase tracking-[0.5px]">Category</th>
                              <th className="text-center px-[12px] py-[8px] font-bold text-gray-500 text-[11px] uppercase tracking-[0.5px]">Open A/C</th>
                              <th className="text-right px-[12px] py-[8px] font-bold text-gray-500 text-[11px] uppercase tracking-[0.5px]">Total Outstanding</th>
                            </tr>
                          </thead>
                          <tbody>
                            {CATEGORY_DEFS.filter(def => (categoryCounts[def.key] || 0) > 0).map((def, idx) => {
                              const accs = categoryAccounts[def.key] || [];
                              const totalOutstanding = accs.reduce((sum, a) => sum + a.outstanding_balance, 0);
                              return (
                                <tr
                                  key={def.key}
                                  onClick={() => setActiveAccountFilter(activeAccountFilter === def.key ? null : def.key)}
                                  className={`border-b border-gray-100 cursor-pointer transition-colors hover:bg-gray-50/70 ${activeAccountFilter === def.key ? def.bg : ""
                                    }`}
                                >
                                  <td className="px-[12px] py-[10px]">
                                    <div className="flex items-center gap-[8px]">
                                      <span className={`text-[10px] font-bold px-[6px] py-[2px] rounded-[6px] ${def.bg} ${def.color} ${def.border} border`}>
                                        {def.short}
                                      </span>
                                      <span className={`font-semibold ${activeAccountFilter === def.key ? def.color : "text-gray-700"}`}>{def.label}</span>
                                    </div>
                                  </td>
                                  <td className="px-[12px] py-[10px] text-center">
                                    <span className={`text-[14px] font-black ${activeAccountFilter === def.key ? def.color : "text-gray-800"}`}>
                                      {categoryCounts[def.key] || 0}
                                    </span>
                                  </td>
                                  <td className="px-[12px] py-[10px] text-right font-semibold text-gray-700">
                                    ₹{totalOutstanding.toLocaleString("en-IN")}
                                  </td>
                                </tr>
                              );
                            })}
                            {/* Totals row */}
                            <tr className="bg-gray-50 font-bold">
                              <td className="px-[12px] py-[10px] text-gray-800">Total Open Accounts</td>
                              <td className="px-[12px] py-[10px] text-center text-[14px] font-black text-primary">{openAccounts.length}</td>
                              <td className="px-[12px] py-[10px] text-right text-gray-800">
                                ₹{openAccounts.reduce((s, a) => s + a.outstanding_balance, 0).toLocaleString("en-IN")}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* ── Filtered Account Detail Cards ── */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-[20px]">

                      {/* Account list (filtered) */}
                      <div className="lg:col-span-2">
                        <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm">
                          <h4 className="text-[12px] font-bold text-gray-500 uppercase tracking-[0.5px] mb-[12px]">
                            {activeAccountFilter ? `${activeAccountFilter} — Open Accounts (${filteredAccounts.length})` : `All Open Accounts (${openAccounts.length})`}
                          </h4>

                          {filteredAccounts.length === 0 ? (
                            <div className="py-[32px] text-center text-gray-400 text-[13px]">
                              No open accounts found for this category.
                            </div>
                          ) : (
                            <div className="divide-y divide-gray-100">
                              {filteredAccounts.map((acc, index) => (
                                <div key={index} className="py-[12px] flex items-center justify-between first:pt-0 last:pb-0">
                                  <div>
                                    <div className="flex items-center gap-[6px]">
                                      <h4 className="text-[13px] font-bold text-gray-800">{acc.lender}</h4>
                                      <span className="text-[10px] font-semibold px-[6px] py-[1.5px] rounded-[8px] bg-emerald-50 text-emerald-700">
                                        Active
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-gray-400 mt-[2px]">
                                      {acc.type}
                                      {acc.open_date ? ` | Opened: ${(String(acc.open_date).match(/^\d{8}$/) ? new Date(`${String(acc.open_date).slice(0, 4)}-${String(acc.open_date).slice(4, 6)}-${String(acc.open_date).slice(6, 8)}`) : new Date(acc.open_date)).toLocaleDateString("en-IN", { year: "numeric", month: "short" })}` : ""}
                                    </p>
                                  </div>
                                  <div className="text-right">
                                    <div className="text-[13px] font-extrabold text-gray-800">₹{acc.outstanding_balance.toLocaleString("en-IN")}</div>
                                    <div className="flex items-center gap-[4px] justify-end mt-[2px]">
                                      <span className={`w-[6px] h-[6px] rounded-full ${acc.payment_status.includes("Past Due") ? "bg-rose-500" : "bg-emerald-500"}`} />
                                      <span className={`text-[11px] font-medium ${acc.payment_status.includes("Past Due") ? "text-rose-600" : "text-gray-500"}`}>
                                        {acc.payment_status}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* AI Recommendations */}
                      <div className="lg:col-span-1 self-start">
                        <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm relative overflow-hidden">
                          <div className="absolute -right-[20px] -bottom-[20px] w-[110px] h-[110px] rounded-full bg-primary/5" />

                          <div className="flex items-center gap-[8px] mb-[14px]">
                            <Sparkles className="w-[18px] h-[18px] text-primary" />
                            <h3 className="text-[13px] font-bold text-gray-800">FinHeal AI Recommendations</h3>
                          </div>

                          <div className="space-y-[12px] relative z-10">
                            {dynamicRecommendations.map((rec, idx) => (
                              <div
                                key={idx}
                                className={`text-[12px] border rounded-[16px] p-4 flex flex-col gap-2 shadow-xs transition-all ${rec.type === "alert"
                                    ? "bg-rose-50/50 border-rose-100 text-rose-950"
                                    : rec.type === "warning"
                                      ? "bg-amber-50/50 border-amber-100 text-amber-950"
                                      : "bg-blue-50/30 border-blue-100 text-blue-950"
                                  }`}
                              >
                                <div className="flex items-center gap-1.5 font-bold text-[12px]">
                                  <span>{rec.type === "alert" ? "🔴" : rec.type === "warning" ? "⚠️" : "💡"}</span>
                                  <span>{rec.title}</span>
                                </div>
                                <p className="leading-relaxed font-semibold opacity-90">{rec.desc}</p>
                                <div className={`text-[11px] p-3 rounded-[12px] mt-1 border leading-relaxed ${rec.type === "alert"
                                    ? "bg-rose-100/30 border-rose-200/50 text-rose-800"
                                    : rec.type === "warning"
                                      ? "bg-amber-100/30 border-amber-200/50 text-amber-800"
                                      : "bg-blue-100/30 border-blue-200/50 text-blue-800"
                                  }`}>
                                  <strong className="block mb-0.5">Lender Policy Check:</strong>
                                  {rec.rule}
                                </div>
                              </div>
                            ))}
                          </div>

                          <button
                            onClick={handleTalkToAdvisorClick}
                            className="mt-[20px] w-full bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-[9px] rounded-[10px] text-[12px] transition-all flex items-center justify-center gap-[6px] border border-gray-200 cursor-pointer"
                          >
                            Talk to Credit Score Repair Expert
                          </button>
                        </div>
                      </div>
                    </div>

                  </div>
                );
              })()}

              {/* Tab 2: EMI Calculator */}
              {activeTab === "emi" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[24px] rounded-[20px] border border-gray-200 bg-white p-[24px] shadow-sm">

                  {/* Inputs */}
                  <div className="space-y-[20px]">
                    <h3 className="text-[14px] font-bold text-gray-800">EMI Calculator</h3>

                    <div>
                      <div className="flex justify-between text-[12px] font-semibold text-gray-600 mb-[6px]">
                        <span>Loan Amount</span>
                        <span className="text-primary font-bold">₹{Number(emiAmount).toLocaleString("en-IN")}</span>
                      </div>
                      <input
                        type="range"
                        min="50000"
                        max="20000000"
                        step="25000"
                        value={emiAmount}
                        onChange={(e) => setEmiAmount(e.target.value)}
                        className="w-full accent-primary h-[4px] rounded-lg bg-gray-200"
                      />
                      <div className="flex justify-between text-[10px] text-gray-400 mt-[4px]">
                        <span>₹50K</span>
                        <span>₹2 Cr</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-[16px]">
                      <div>
                        <label className="text-[11px] font-bold text-gray-600 uppercase block mb-[6px]">Interest Rate (%)</label>
                        <input
                          type="number"
                          step="0.05"
                          min="5"
                          max="25"
                          value={emiRate}
                          onChange={(e) => setEmiRate(e.target.value)}
                          className="w-full px-[10px] py-[8px] border border-gray-300 rounded-[10px] text-[13px]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-gray-600 uppercase block mb-[6px]">Tenure (Years)</label>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          value={emiTenure}
                          onChange={(e) => setEmiTenure(e.target.value)}
                          className="w-full px-[10px] py-[8px] border border-gray-300 rounded-[10px] text-[13px]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Outputs */}
                  <div className="bg-gray-50 border border-gray-100 rounded-[16px] p-[20px] flex flex-col justify-between">
                    <div>
                      <div className="text-center py-[10px] border-b border-gray-200/60 mb-[16px]">
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-[0.5px]">Your Monthly EMI</span>
                        <div className="text-[32px] font-black text-primary mt-[2px]">₹{emiOutput.monthlyPayment.toLocaleString("en-IN")}</div>
                      </div>

                      <div className="space-y-[8px]">
                        <div className="flex justify-between text-[12px] text-gray-600">
                          <span>Principal Loan Amount:</span>
                          <span className="font-semibold text-gray-800">₹{Number(emiAmount).toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between text-[12px] text-gray-600">
                          <span>Total Interest Payable:</span>
                          <span className="font-semibold text-gray-800">₹{emiOutput.totalInterest.toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between text-[12px] text-gray-600 border-t border-gray-200/40 pt-[8px] mt-[8px]">
                          <span>Total Amount Payable:</span>
                          <span className="font-bold text-gray-800">₹{emiOutput.totalPayable.toLocaleString("en-IN")}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onApplyNow?.("general", Number(emiAmount), Number(emiRate), Number(emiTenure))}
                      className="w-full bg-primary text-white font-bold py-[10px] rounded-[10px] text-[12px] hover:opacity-95 transition-all mt-[16px] cursor-pointer"
                    >
                      Apply for this Loan via Chat
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 3: Eligibility Checker */}
              {activeTab === "eligibility" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-[24px]">

                  {/* Left Side: Inputs */}
                  <div className="lg:col-span-1 rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm space-y-[18px]">
                    <h3 className="text-[14px] font-bold text-gray-800">Eligibility Criteria</h3>

                    <div>
                      <label className="text-[11px] font-bold text-gray-600 uppercase block mb-[4px]">Loan Category</label>
                      <select
                        value={eligLoanType}
                        onChange={(e) => setEligLoanType(e.target.value)}
                        className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px] focus:outline-none focus:border-primary"
                      >
                        <option value="home">🏠 Home Loan</option>
                        <option value="personal">💳 Personal Loan</option>
                        <option value="business">💼 Business Loan</option>
                        <option value="lap">🏢 Loan Against Property</option>
                        <option value="education">🎓 Education Loan</option>
                        <option value="professional">🩺 Professional Loan</option>
                      </select>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-gray-600 mb-[4px]">
                        <span>Monthly Gross Income</span>
                        <span className="text-primary font-bold">₹{Number(eligIncome).toLocaleString("en-IN")}</span>
                      </div>
                      <input
                        type="range"
                        min="10000"
                        max="500000"
                        step="5000"
                        value={eligIncome}
                        onChange={(e) => setEligIncome(e.target.value)}
                        className="w-full accent-primary h-[4px]"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-gray-600 mb-[4px]">
                        <span>Existing Monthly EMIs</span>
                        <span className="text-primary font-bold">₹{Number(eligEmi).toLocaleString("en-IN")}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={Number(eligIncome) || 0}
                        step="2500"
                        value={eligEmi}
                        onChange={(e) => setEligEmi(e.target.value)}
                        className="w-full accent-primary h-[4px]"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-gray-600 uppercase block mb-[6px]">Tenure (Years)</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={eligTenure}
                        onChange={(e) => setEligTenure(e.target.value)}
                        className="w-full px-[10px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                      />
                    </div>

                    {/* FOIR status meter */}
                    <div className="pt-[10px] border-t border-gray-100">
                      <div className="flex justify-between text-[12px] text-gray-600 mb-[4px]">
                        <span>Obligation Ratio (FOIR):</span>
                        <span className={`font-bold ${eligibilityOutput.foirPct > 45 ? "text-rose-500" : "text-emerald-500"}`}>
                          {eligibilityOutput.foirPct}%
                        </span>
                      </div>
                      <div className="h-[4px] bg-gray-200 rounded-[4px] overflow-hidden">
                        <div
                          className={`h-full ${eligibilityOutput.foirPct > 45 ? "bg-rose-500" : "bg-emerald-500"}`}
                          style={{ width: `${Math.min(eligibilityOutput.foirPct, 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-gray-400 mt-[2px] block">Lenders prefer FOIR ratio below {eligibilityOutput.maxFoirPct}%</span>
                    </div>
                  </div>

                  {/* Right Side: Matched Offers */}
                  <div className="lg:col-span-2 rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm">
                    <div className="flex items-center justify-between mb-[14px]">
                      <h3 className="text-[13px] font-bold text-gray-800">Lender Approval Matching Engine</h3>
                      <span className="text-[11px] text-gray-400 font-semibold">CIBIL score tied: {report.score}</span>
                    </div>

                    {isLoadingLenders ? (
                      <div className="text-center py-[48px] text-gray-400">Loading catalog offers...</div>
                    ) : eligibilityOutput.offers.length === 0 ? (
                      <div className="text-center py-[48px] text-gray-400">No lenders registered for this category.</div>
                    ) : (
                      <div className="space-y-[12px]">
                        {eligibilityOutput.offers.map((off, idx) => (
                          <div key={idx} className={`border rounded-[14px] p-[14px] flex flex-col sm:flex-row sm:items-center justify-between transition-all hover:bg-gray-55 ${off.likelihood === "Ineligible" ? "border-gray-100 opacity-60" : "border-gray-200"}`}>
                            <div>
                              <div className="flex items-center gap-[8px]">
                                <h4 className="text-[13px] font-bold text-gray-800">{off.lender.name}</h4>
                                <span className={`text-[10px] font-bold px-[8px] py-[2px] rounded-[10px] border ${off.likelihood === "High" ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
                                    off.likelihood === "Medium" ? "bg-blue-50 text-blue-700 border-blue-100" :
                                      off.likelihood === "Low" ? "bg-amber-50 text-amber-700 border-amber-100" :
                                        "bg-rose-50 text-rose-700 border-rose-100"
                                  }`}>
                                  {off.likelihood} Odds
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-400 mt-[2px]">Rates: {off.lender.minRate}% - {off.lender.maxRate}%</p>

                              {/* Reasons list for poor/ineligible cards */}
                              {off.reasons.length > 0 && (
                                <div className="mt-[6px] space-y-[2px]">
                                  {off.reasons.map((r, i) => (
                                    <p key={i} className="text-[10px] text-rose-500 font-medium flex items-center gap-[4px]">
                                      <AlertCircle className="w-[10px] h-[10px] shrink-0" />
                                      <span>{r}</span>
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="text-left sm:text-right mt-[8px] sm:mt-0">
                              <span className="text-[11px] text-gray-400 block font-medium">Eligible Loan Limit</span>
                              <div className="text-[15px] font-black text-gray-800">
                                {off.likelihood === "Ineligible" ? "₹0" : `₹${off.eligibleLimit.toLocaleString("en-IN")}`}
                              </div>

                              {off.likelihood !== "Ineligible" && (
                                <button
                                  onClick={() => onApplyNow?.(off.lender.category, off.eligibleLimit, off.lender.minRate, Number(eligTenure), `Approved offer with ${off.lender.name}`)}
                                  className="mt-[6px] bg-primary hover:opacity-95 text-white font-bold px-[12px] py-[4px] rounded-[8px] text-[11px] cursor-pointer"
                                >
                                  Apply Now
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 4: Compare Loans */}
              {activeTab === "compare" && (
                <div className="space-y-[20px]">

                  {/* Sliding Inputs Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                    {/* Loan A */}
                    <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm space-y-[12px]">
                      <h4 className="text-[13px] font-bold text-gray-800 border-b border-gray-100 pb-[8px]">Loan Offer A</h4>

                      <div>
                        <div className="flex justify-between text-[11px] text-gray-600 mb-[4px]">
                          <span>Loan Amount</span>
                          <span className="font-bold text-primary">₹{Number(compAmountA).toLocaleString("en-IN")}</span>
                        </div>
                        <input
                          type="range"
                          min="50000"
                          max="10000000"
                          step="50000"
                          value={compAmountA}
                          onChange={(e) => setCompAmountA(e.target.value)}
                          className="w-full accent-primary h-[3px]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-[12px]">
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Rate (%)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={compRateA}
                            onChange={(e) => setCompRateA(e.target.value)}
                            className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Tenure (Yrs)</label>
                          <input
                            type="number"
                            value={compTenureA}
                            onChange={(e) => setCompTenureA(e.target.value)}
                            className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Loan B */}
                    <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm space-y-[12px]">
                      <h4 className="text-[13px] font-bold text-gray-800 border-b border-gray-100 pb-[8px]">Loan Offer B</h4>

                      <div>
                        <div className="flex justify-between text-[11px] text-gray-600 mb-[4px]">
                          <span>Loan Amount</span>
                          <span className="font-bold text-primary">₹{Number(compAmountB).toLocaleString("en-IN")}</span>
                        </div>
                        <input
                          type="range"
                          min="50000"
                          max="10000000"
                          step="50000"
                          value={compAmountB}
                          onChange={(e) => setCompAmountB(e.target.value)}
                          className="w-full accent-primary h-[3px]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-[12px]">
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Rate (%)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={compRateB}
                            onChange={(e) => setCompRateB(e.target.value)}
                            className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Tenure (Yrs)</label>
                          <input
                            type="number"
                            value={compTenureB}
                            onChange={(e) => setCompTenureB(e.target.value)}
                            className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Side-by-Side Comparison Output Card */}
                  <div className="rounded-[20px] border border-gray-200 bg-white p-[20px] shadow-sm">
                    <h4 className="text-[13px] font-bold text-gray-800 mb-[14px]">Comparison Breakdown</h4>

                    <div className="grid grid-cols-3 gap-[10px] text-center border-b border-gray-100 pb-[10px] mb-[10px] text-[12px] font-semibold text-gray-500">
                      <div>Metric</div>
                      <div>Loan Offer A</div>
                      <div>Loan Offer B</div>
                    </div>

                    <div className="space-y-[10px] text-center text-[13px]">
                      <div className="grid grid-cols-3 gap-[10px] py-[6px] border-b border-gray-55 items-center">
                        <div className="text-left font-medium text-gray-500">Monthly EMI</div>
                        <div className="font-extrabold text-gray-800">₹{comparisonOutput.loanA.emi.toLocaleString("en-IN")}</div>
                        <div className="font-extrabold text-gray-800">₹{comparisonOutput.loanB.emi.toLocaleString("en-IN")}</div>
                      </div>

                      <div className="grid grid-cols-3 gap-[10px] py-[6px] border-b border-gray-55 items-center">
                        <div className="text-left font-medium text-gray-500">Total Interest</div>
                        <div className="font-bold text-gray-700">₹{comparisonOutput.loanA.totalInterest.toLocaleString("en-IN")}</div>
                        <div className="font-bold text-gray-700">₹{comparisonOutput.loanB.totalInterest.toLocaleString("en-IN")}</div>
                      </div>

                      <div className="grid grid-cols-3 gap-[10px] py-[6px] border-b border-gray-55 items-center">
                        <div className="text-left font-medium text-gray-500">Total Outflow</div>
                        <div className="font-bold text-gray-700">₹{comparisonOutput.loanA.totalPayable.toLocaleString("en-IN")}</div>
                        <div className="font-bold text-gray-700">₹{comparisonOutput.loanB.totalPayable.toLocaleString("en-IN")}</div>
                      </div>
                    </div>

                    {/* AI Recommendation Decision */}
                    <div className="mt-[16px] bg-primary/5 border border-primary/10 rounded-[14px] p-[14px] flex items-center justify-between">
                      <div className="flex items-center gap-[8px]">
                        <Sparkles className="w-[18px] h-[18px] text-primary shrink-0 animate-bounce" />
                        <div>
                          <p className="text-[12px] text-gray-600 font-medium">FinHeal AI analysis shows:</p>
                          <p className="text-[14px] font-black text-gray-800">
                            {comparisonOutput.bestLoan} saves you ₹{comparisonOutput.interestDiff.toLocaleString("en-IN")} in interest outflow!
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          const isA = comparisonOutput.bestLoan === "Loan A";
                          onApplyNow?.(
                            "compare",
                            isA ? Number(compAmountA) : Number(compAmountB),
                            isA ? Number(compRateA) : Number(compRateB),
                            isA ? Number(compTenureA) : Number(compTenureB)
                          );
                        }}
                        className="bg-primary hover:opacity-95 text-white text-[12px] font-bold px-[14px] py-[8px] rounded-[10px] cursor-pointer"
                      >
                        Apply Best Loan
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 5: Prepayment Planner */}
              {activeTab === "prepayment" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[24px] rounded-[20px] border border-gray-200 bg-white p-[24px] shadow-sm">

                  {/* Left Side: Inputs */}
                  <div className="space-y-[18px]">
                    <h3 className="text-[14px] font-bold text-gray-800">Prepayment Planner</h3>

                    <div>
                      <div className="flex justify-between text-[11px] text-gray-600 mb-[4px]">
                        <span>Current Loan Principal</span>
                        <span className="font-bold text-primary">₹{Number(prepAmount).toLocaleString("en-IN")}</span>
                      </div>
                      <input
                        type="range"
                        min="50000"
                        max="5000000"
                        step="25000"
                        value={prepAmount}
                        onChange={(e) => setPrepAmount(e.target.value)}
                        className="w-full accent-primary h-[3px]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-[12px]">
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Rate (%)</label>
                        <input
                          type="number"
                          value={prepRate}
                          onChange={(e) => setPrepRate(e.target.value)}
                          className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Tenure (Yrs)</label>
                        <input
                          type="number"
                          value={prepTenure}
                          onChange={(e) => setPrepTenure(e.target.value)}
                          className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-[12px] pt-[10px] border-t border-gray-100">
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">Extra Monthly Pay</label>
                        <input
                          type="number"
                          step="500"
                          value={prepExtraPay}
                          onChange={(e) => setPrepExtraPay(e.target.value)}
                          className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 uppercase block mb-[4px]">One-Time Lump Sum</label>
                        <input
                          type="number"
                          step="1000"
                          value={prepLumpSum}
                          onChange={(e) => setPrepLumpSum(e.target.value)}
                          className="w-full px-[8px] py-[6px] border border-gray-300 rounded-[8px] text-[12px]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Side: Savings Output */}
                  <div className="bg-gray-50 border border-gray-100 rounded-[16px] p-[20px] flex flex-col justify-between">
                    <div>
                      <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-[0.5px] mb-[12px]">Prepayment Savings Summary</h4>

                      <div className="space-y-[12px] mb-[16px]">
                        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-[14px] p-[12px] flex items-center justify-between">
                          <div className="flex items-center gap-[6px]">
                            <TrendingUp className="w-[18px] h-[18px] text-emerald-600 shrink-0" />
                            <span className="text-[12px] text-gray-700 font-semibold">Total Interest Saved:</span>
                          </div>
                          <span className="text-[16px] font-black text-emerald-700">
                            ₹{prepaymentOutput.interestSaved.toLocaleString("en-IN")}
                          </span>
                        </div>

                        <div className="bg-blue-500/10 border border-blue-500/20 rounded-[14px] p-[12px] flex items-center justify-between">
                          <div className="flex items-center gap-[6px]">
                            <Calendar className="w-[18px] h-[18px] text-blue-600 shrink-0" />
                            <span className="text-[12px] text-gray-700 font-semibold">Tenure Reduced By:</span>
                          </div>
                          <span className="text-[16px] font-black text-blue-700">
                            {prepaymentOutput.tenureReductionYears} Years
                          </span>
                        </div>
                      </div>

                      <div className="space-y-[6px] text-[11.5px] text-gray-500">
                        <div className="flex justify-between">
                          <span>Standard Total Interest:</span>
                          <span>₹{prepaymentOutput.standardInterest.toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Interest after prepayments:</span>
                          <span>₹{prepaymentOutput.prepaidInterest.toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Revised Tenure:</span>
                          <span>{((prepaymentOutput.monthsElapsed) / 12).toFixed(1)} years</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handleConsultPrepaymentClick}
                      className="w-full bg-gray-100 border border-gray-200 hover:bg-gray-200 text-gray-800 font-bold py-[9px] rounded-[10px] text-[12px] transition-all flex items-center justify-center gap-[6px] cursor-pointer mt-[16px]"
                    >
                      Consult Advisor on Debt Prepayment Strategy
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </ErrorBoundary>
      )}
      </div>

      {/* Terms & Conditions Modal */}
      <PolicyModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
        defaultTab={activeTermsTab}
        showAcceptCheckbox={!report}
        agreed={agreedToTerms}
        onAgreeChange={setAgreedToTerms}
      />

      {/* Pre-Session Agenda Preview Modal */}
      {isAgendaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[6px] animate-fade-in">
          <div className="bg-white rounded-[24px] max-w-[500px] w-full shadow-2xl animate-scale-up border border-gray-100 max-h-[90vh] flex flex-col overflow-hidden">

            {/* Header */}
            <div className="flex justify-between items-center p-6 pb-4 border-b border-gray-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <CalendarCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-[16px] font-extrabold text-gray-800">
                    Confirm Consultation Agenda
                  </h3>
                  <p className="text-[12px] text-gray-400 mt-0.5">This agenda will be sent to your Credit Repair Expert.</p>
                </div>
              </div>
              <button
                onClick={() => setIsAgendaModalOpen(false)}
                className="p-1.5 hover:bg-gray-150 rounded-full transition-colors cursor-pointer border-none bg-transparent"
              >
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-6 py-4 space-y-4">
              <p className="text-[12.5px] text-gray-600 font-semibold leading-relaxed text-left">
                FinHeal AI has compiled the following key findings and discussion topics from your credit report:
              </p>

              <div className="space-y-3 text-left">
                {compiledAgenda.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-[16px] border border-gray-150 bg-gray-50/50 flex items-start gap-3"
                  >
                    <div className="w-5 h-5 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-bold">
                      ✓
                    </div>
                    <div className="flex-1">
                      <span className="text-[12.5px] font-semibold text-gray-700 leading-relaxed block">
                        {item}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="p-6 pt-4 border-t border-gray-100 flex gap-3 shrink-0">
              <button
                onClick={() => setIsAgendaModalOpen(false)}
                className="flex-1 py-2.5 px-4 border border-gray-200 rounded-[10px] text-[12px] font-bold text-gray-700 hover:bg-gray-55 transition-colors cursor-pointer text-center bg-transparent"
              >
                Cancel
              </button>
              <button
                onClick={handleProceedToBooking}
                className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[10px] text-[12px] font-bold transition-colors cursor-pointer shadow-md hover:shadow-lg text-center border-none"
              >
                Proceed to Advisor Booking
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Sub-components for styling cleanliness
interface FactorCardProps {
  label: string;
  value: string;
  subtext: string;
  status: "Excellent" | "Good" | "Poor";
}

function FactorCard({ label, value, subtext, status }: FactorCardProps) {
  return (
    <div className="rounded-[16px] border border-gray-100 bg-gray-55/35 p-[14px] flex flex-col justify-between text-left transition-all hover:-translate-y-[1px] hover:shadow-sm">
      <div>
        <span className="text-[11px] font-semibold text-gray-400 block tracking-[0.5px]">{label}</span>
        <div className="text-[20px] font-extrabold text-gray-800 mt-[4px]">{value}</div>
      </div>
      <div className="mt-[8px]">
        <p className="text-[10px] text-gray-400 leading-none">{subtext}</p>
        <span className={`text-[10px] font-bold inline-block mt-[4px] px-[8px] py-[2px] rounded-[10px] ${status === "Excellent" ? "bg-emerald-50 text-emerald-700" :
            status === "Good" ? "bg-blue-50 text-blue-700" :
              "bg-rose-50 text-rose-700"
          }`}>
          {status}
        </span>
      </div>
    </div>
  );
}

interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function TabButton({ active, onClick, icon, label }: TabButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-[6px] px-[16px] py-[8px] border-b-2 font-bold text-[12px] tracking-tight shrink-0 transition-all cursor-pointer ${active
          ? "border-primary text-primary"
          : "border-transparent text-gray-400 hover:text-gray-600 hover:border-gray-200"
        }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
