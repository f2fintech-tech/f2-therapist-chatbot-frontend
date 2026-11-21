import React from "react";
import { CibilReport } from "../../services/cibil";

interface ExperianBureauPdfTemplateProps {
  report: CibilReport;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(raw: string | undefined | null): string {
  if (!raw) return "-";
  const s = String(raw).replace(/\D/g, "");
  if (s.length === 8) {
    // YYYYMMDD -> DD-MM-YYYY
    return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
  }
  return String(raw) || "-";
}

function fmtAmt(val: unknown): string {
  if (val === undefined || val === null || val === "" || typeof val === "object") return "-";
  const n = Number(String(val).replace(/,/g, ""));
  if (isNaN(n) || n === 0) return "0";
  return n.toLocaleString("en-IN");
}

function getAccountTypeLabel(code: string | undefined): string {
  const types: Record<string, string> = {
    "00": "Other", "01": "Auto Loan", "02": "Housing Loan", "03": "Property Loan",
    "04": "Loan Against Shares/Securities", "05": "Personal Loan", "06": "Consumer Loan",
    "07": "Gold Loan", "08": "Educational Loan", "09": "Leasing",
    "10": "Credit Card", "11": "Commercial Vehicle Loan", "12": "Credit Card",
    "13": "Two Wheeler Loan", "14": "Non-Funded Credit Facility",
    "15": "Loan on Credit Card", "16": "Microfinance-Personal Loan",
    "17": "Microfinance-Home Loan", "18": "Microfinance-Kisan Credit Card",
    "19": "Microfinance-Other", "20": "Pradhan Mantri Awas Yojana",
    "31": "Secured Credit Card", "35": "Corporate Credit Card", "36": "Credit Card",
    "43": "Kisan Credit Card", "51": "Overdraft", "52": "Demand Loan",
    "53": "Term Loan", "54": "Agricultural Loan", "55": "Staff Loan",
    "61": "Business Loan", "62": "Business Loan - General",
    "63": "Business Non-Funded Credit Facility", "64": "Business Loan Against Bank Deposits",
    "65": "Fleet Card", "66": "Commercial Two Wheeler Loan", "67": "Corporate Credit Card",
    "68": "Kisan Credit Card", "69": "Business Installment Loan", "70": "Tractor Loan",
    "99": "Other",
  };
  return types[code || ""] || (code ? `Loan (${code})` : "Loan");
}

function getStatusLabel(code: string | undefined, dateClosed?: string | null): string {
  if (dateClosed && String(dateClosed).trim() !== "" && String(dateClosed).trim() !== "-") {
    return "Closed";
  }
  const s = String(code || "").trim();
  if (s === "11" || s === "21") return "Active";
  if (s === "12" || s === "22") return "Closed";
  if (s === "13") return "Written Off";
  if (s === "14") return "Settled";
  return s === "11" ? "Active" : "Closed";
}

function isCreditCard(accountType: string | undefined): boolean {
  return ["10", "12", "31", "35", "36", "65", "67"].includes(String(accountType || "").trim());
}

// ─── Experian Logo Component ──────────────────────────────────────────────────

const ExperianLogo: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
    <svg width={size * 1.3} height={size * 1.3} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="28" cy="28" r="8" fill="#4338ca" />
      <circle cx="50" cy="20" r="7" fill="#6366f1" />
      <circle cx="70" cy="26" r="6" fill="#818cf8" />
      <circle cx="20" cy="50" r="7" fill="#3730a3" />
      <circle cx="48" cy="48" r="14" fill="#1e40af" />
      <circle cx="78" cy="46" r="7" fill="#60a5fa" />
      <circle cx="24" cy="72" r="6" fill="#be185d" />
      <circle cx="48" cy="76" r="7" fill="#db2777" />
      <circle cx="74" cy="70" r="7" fill="#f43f5e" />
    </svg>
    <div style={{ display: "flex", alignItems: "baseline" }}>
      <span style={{ fontSize: `${size}px`, fontWeight: 800, color: "#1e3a8a", letterSpacing: "-0.8px", fontFamily: "Segoe UI, Arial, sans-serif" }}>
        experian
      </span>
      <span style={{ display: "inline-block", width: `${size * 0.22}px`, height: `${size * 0.22}px`, borderRadius: "50%", background: "#0284c7", marginLeft: "2px", marginBottom: `${size * 0.3}px` }}></span>
      <span style={{ fontSize: `${size * 0.38}px`, color: "#64748b", fontWeight: 700, marginLeft: "3px", verticalAlign: "super" }}>®</span>
    </div>
  </div>
);

// ─── Score Gauge Meter ────────────────────────────────────────────────────────

const ExperianScoreGauge: React.FC<{ score: number; scoreLabel: string; scoreColor: string }> = ({
  score,
  scoreLabel,
  scoreColor,
}) => {
  const minScore = 300;
  const maxScore = 900;
  const clampedScore = Math.min(maxScore, Math.max(minScore, score || 300));
  const pct = (clampedScore - minScore) / (maxScore - minScore);
  const angleDeg = 180 - pct * 180;
  const angleRad = (angleDeg * Math.PI) / 180;

  const cx = 160;
  const cy = 150;
  const r = 110;
  const pointerX = cx + r * Math.cos(angleRad);
  const pointerY = cy - r * Math.sin(angleRad);

  return (
    <div style={{ position: "relative", width: "320px", margin: "0 auto", textAlign: "center" }}>
      <svg width="320" height="190" viewBox="0 0 320 190">
        <defs>
          <linearGradient id="experianGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f87171" />     {/* red */}
            <stop offset="35%" stopColor="#fb923c" />    {/* light orange */}
            <stop offset="65%" stopColor="#facc15" />    {/* amber */}
            <stop offset="85%" stopColor="#4ade80" />    {/* light green */}
            <stop offset="100%" stopColor="#16a34a" />   {/* deep green */}
          </linearGradient>
          <filter id="shadowG" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.08" />
          </filter>
        </defs>

        <path
          d="M 35 150 A 125 125 0 0 1 285 150"
          fill="none"
          stroke="#f1f5f9"
          strokeWidth="18"
          strokeLinecap="round"
        />

        <path
          d="M 50 150 A 110 110 0 0 1 270 150"
          fill="none"
          stroke="url(#experianGaugeGrad)"
          strokeWidth="12"
          strokeLinecap="round"
        />

        <circle
          cx={pointerX}
          cy={pointerY}
          r="9"
          fill="#ffffff"
          stroke="#0284c7"
          strokeWidth="3.5"
          filter="url(#shadowG)"
        />

        <g transform={`rotate(${180 - angleDeg}, ${cx}, ${cy})`}>
          <polygon
            points={`${cx - 75},${cy} ${cx - 95},${cy - 5} ${cx - 95},${cy + 5}`}
            fill="#1e293b"
          />
        </g>

        <text
          x={cx}
          y={cy - 20}
          textAnchor="middle"
          fill="#1e293b"
          fontSize="44"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {score || "N/A"}
        </text>
        <text
          x={cx}
          y={cy + 8}
          textAnchor="middle"
          fill={scoreColor}
          fontSize="14"
          fontWeight="700"
          letterSpacing="0.05em"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {scoreLabel}
        </text>

        <text
          x="32"
          y="166"
          textAnchor="start"
          fill="#ef4444"
          fontSize="12"
          fontWeight="700"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          300
        </text>
        <text
          x="288"
          y="166"
          textAnchor="end"
          fill="#16a34a"
          fontSize="12"
          fontWeight="700"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          900
        </text>
      </svg>
    </div>
  );
};

// ─── Header & Footer Components ───────────────────────────────────────────────

const PageHeader: React.FC<{ reportNumber: string; reportDate: string }> = ({ reportNumber, reportDate }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1.5px solid #e2e8f0", paddingBottom: "10px", marginBottom: "16px" }}>
    <ExperianLogo size={24} />
    <div style={{ textAlign: "right", fontSize: "10px", color: "#64748b", lineHeight: "1.5" }}>
      <div>Report Number (ECN) : <strong style={{ color: "#1e3a8a" }}>{reportNumber}</strong></div>
      <div>Report Date : <strong style={{ color: "#1e3a8a" }}>{fmtDate(reportDate)}</strong></div>
    </div>
  </div>
);

const PageFooter: React.FC = () => (
  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "8px", marginTop: "14px", display: "flex", justifyContent: "space-between", fontSize: "9px", color: "#94a3b8" }}>
    <span>Experian Credit Information Report • Strictly Confidential</span>
    <span>Generated by Experian India</span>
  </div>
);

// ─── Parse Account History DPD for 3-Year Circle Matrix ───────────────────────

interface DPDCell {
  dpd: string;
  color: string;
}

function parseAccountDPDMatrix(acc: any, reportDateStr: string): {
  years: number[];
  matrix: Record<number, Record<number, DPDCell>>;
} {
  const matrix: Record<number, Record<number, DPDCell>> = {};
  const foundYears = new Set<number>();

  // 1. Try reading from CAIS_Account_History object / array if present
  let histEntries: any[] = [];
  const rawHist = acc?.CAIS_Account_History;
  if (rawHist) {
    if (Array.isArray(rawHist)) histEntries = rawHist;
    else if (typeof rawHist === "object") histEntries = Object.values(rawHist);
  }

  for (const h of histEntries) {
    const yr = Number(h.Year || h.year);
    const mo = Number(h.Month || h.month);
    const dpdVal = String(h.Days_Past_Due ?? h.days_past_due ?? "").trim();
    if (yr && mo >= 1 && mo <= 12) {
      foundYears.add(yr);
      if (!matrix[yr]) matrix[yr] = {};

      let color = "#16a34a"; // Green
      if (dpdVal === "0" || dpdVal === "00" || dpdVal === "000") {
        color = "#16a34a"; // Green paid on time
      } else if (!isNaN(Number(dpdVal)) && Number(dpdVal) > 0) {
        color = Number(dpdVal) < 90 ? "#ea580c" : "#b91c1c"; // Orange vs Red
      }

      matrix[yr][mo] = { dpd: dpdVal || "0", color };
    }
  }

  // 2. Fallback / supplement with Payment_History_Profile (36-char string)
  const profile = String(acc?.Payment_History_Profile || acc?.payment_history_profile || "").trim();
  if (profile) {
    let refYear = new Date().getFullYear();
    let refMonth = new Date().getMonth() + 1;
    if (reportDateStr && reportDateStr.length >= 6) {
      const y = parseInt(reportDateStr.slice(0, 4));
      const m = parseInt(reportDateStr.slice(4, 6));
      if (!isNaN(y) && !isNaN(m)) {
        refYear = y;
        refMonth = m;
      }
    }

    for (let i = 0; i < profile.length && i < 36; i++) {
      const ch = profile[i];
      let m = refMonth - i;
      let y = refYear;
      while (m <= 0) {
        m += 12;
        y--;
      }

      foundYears.add(y);
      if (!matrix[y]) matrix[y] = {};

      if (!matrix[y][m]) {
        if (ch === "0") {
          matrix[y][m] = { dpd: "0", color: "#16a34a" };
        } else if (ch === "?" || ch === "X" || ch === "x" || ch === " ") {
          // not reported / blank
        } else if (!isNaN(Number(ch)) && Number(ch) > 0) {
          const num = Number(ch);
          matrix[y][m] = { dpd: String(num * 30), color: num <= 2 ? "#ea580c" : "#b91c1c" };
        } else if (["S", "M", "B", "D", "L"].includes(ch.toUpperCase())) {
          matrix[y][m] = { dpd: ch.toUpperCase(), color: "#ea580c" };
        }
      }
    }
  }

  // Determine top 3 years to display
  let sortedYears = Array.from(foundYears).sort((a, b) => b - a);
  if (sortedYears.length === 0) {
    const curY = new Date().getFullYear();
    sortedYears = [curY, curY - 1, curY - 2];
  } else if (sortedYears.length === 1) {
    sortedYears = [sortedYears[0], sortedYears[0] - 1, sortedYears[0] - 2];
  } else if (sortedYears.length === 2) {
    sortedYears = [sortedYears[0], sortedYears[1], sortedYears[1] - 1];
  } else {
    sortedYears = sortedYears.slice(0, 3);
  }

  return { years: sortedYears, matrix };
}

// ─── Main ExperianBureauPdfTemplate Component ─────────────────────────────────

export const ExperianBureauPdfTemplate = React.forwardRef<HTMLDivElement, ExperianBureauPdfTemplateProps>(
  ({ report }, ref) => {
    // ── Data Extraction ──
    const raw = report?.raw_bureau_json || {};
    const creditReport =
      raw?.result?.response?.data?.credit_report ||
      raw?.response?.data?.credit_report ||
      raw?.data?.credit_report ||
      raw?.credit_report || {};

    const profileHeader = creditReport?.CreditProfileHeader || {};
    const caisAccount = creditReport?.CAIS_Account || {};
    const capsData = creditReport?.CAPS || {};

    const reportNumber = profileHeader?.ReportNumber || raw?.transaction_id || report?.report_number || "12033350879";
    const reportDateRaw = profileHeader?.ReportDate || report?.report_date || "";
    const reportDate = reportDateRaw || new Date().toISOString().slice(0, 10).replace(/-/g, "");

    // Consumer Info
    const consumerName = report?.name || "Consumer";
    const firstName = consumerName.split(" ")[0] || consumerName;
    const dob = report?.date_of_birth || (report as any)?.dob || "";
    const pan = report?.pan || "";
    const mobile = report?.phone || (report as any)?.mobile || "";
    const email = report?.email || "";

    // Score
    const score = report?.score ?? 0;
    const scoreLabel = score >= 750 ? "EXCELLENT" : score >= 700 ? "GOOD" : score >= 650 ? "FAIR" : score >= 600 ? "AVERAGE" : "POOR";
    const scoreColor = score >= 750 ? "#16a34a" : score >= 700 ? "#2563eb" : score >= 650 ? "#d97706" : "#dc2626";

    // Accounts Extraction
    let accountsRaw: Record<string, any>[] = [];
    const detailsRaw = caisAccount?.CAIS_Account_DETAILS;
    if (detailsRaw) {
      if (Array.isArray(detailsRaw)) accountsRaw = detailsRaw;
      else if (typeof detailsRaw === "object") accountsRaw = Object.values(detailsRaw) as Record<string, any>[];
    }
    if (accountsRaw.length === 0 && report?.accounts?.length) {
      accountsRaw = report.accounts.map((a: any) => ({
        Subscriber_Name: a.lender || a.bank_name,
        Account_Type: a.type || a.account_type,
        Account_Number: a.account_number,
        AccountHoldertypeCode: a.ownership === "Joint" ? "2" : "1",
        Open_Date: (a.open_date || a.opened_date || "")?.replace(/-/g, ""),
        Date_Closed: (a.end_date || a.date_closed || "")?.replace(/-/g, ""),
        Account_Status: a.is_active ? "11" : "12",
        Date_Reported: (a.date_reported || a.last_updated || "")?.replace(/-/g, ""),
        Date_of_Last_Payment: (a.last_payment_date || "")?.replace(/-/g, ""),
        Highest_Credit_or_Original_Loan_Amount: a.sanctioned_amount || a.credit_limit || a.loan_amount,
        Credit_Limit_Amount: a.credit_limit,
        Current_Balance: a.outstanding_balance || a.current_balance,
        Amount_Past_Due: a.past_due_amount || a.amount_past_due || a.overdue_amount,
        Rate_of_Interest: a.interest_rate,
        Repayment_Tenure: a.tenure_months || a.tenure,
        Payment_History_Profile: a.payment_history_profile || a.payment_history,
        CAIS_Account_History: a.cais_account_history || a.history || {},
      }));
    }

    // Enquiries Extraction
    let enquiriesRaw: Record<string, any>[] = [];
    const capsDetails = capsData?.CAPS_Application_Details;
    if (capsDetails) {
      if (Array.isArray(capsDetails)) enquiriesRaw = capsDetails;
      else if (typeof capsDetails === "object") enquiriesRaw = Object.values(capsDetails) as Record<string, unknown>[];
    }
    const repAny = report as any;
    if (enquiriesRaw.length === 0 && repAny?.enquiries?.length) {
      enquiriesRaw = repAny.enquiries.map((e: any) => ({
        Date_of_Request_Non_Normalized: (e.date || "")?.replace(/-/g, ""),
        Subscriber_Name: e.institution || e.lender || "-",
        CAPS_Applicant_Details: {
          Amount_Financed: e.amount || 0,
        },
        Enquiry_Reason: e.purpose || "-",
      }));
    }

    // Summary Counts
    const activeLoans = accountsRaw.filter(a => !isCreditCard(String(a.Account_Type || "")) && getStatusLabel(String(a.Account_Status || ""), a.Date_Closed) === "Active").length;
    const activeCCs = accountsRaw.filter(a => isCreditCard(String(a.Account_Type || "")) && getStatusLabel(String(a.Account_Status || ""), a.Date_Closed) === "Active").length;
    const totalLoans = accountsRaw.filter(a => !isCreditCard(String(a.Account_Type || ""))).length;
    const totalCCs = accountsRaw.filter(a => isCreditCard(String(a.Account_Type || ""))).length;

    const totalOutstandingLoans = accountsRaw
      .filter(a => !isCreditCard(String(a.Account_Type || "")))
      .reduce((s, a) => s + (Number(a.Current_Balance) || 0), 0);

    const totalCCOutstanding = accountsRaw
      .filter(a => isCreditCard(String(a.Account_Type || "")))
      .reduce((s, a) => s + (Number(a.Current_Balance) || 0), 0);

    const totalOverdue = accountsRaw.reduce((s, a) => s + (Number(a.Amount_Past_Due) || 0), 0);
    const recentEnquiries = enquiriesRaw.filter(e => {
      const d = String(e.Date_of_Request_Non_Normalized || "");
      if (!d) return false;
      const ms = new Date(d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d).getTime();
      return (Date.now() - ms) < 90 * 24 * 60 * 60 * 1000;
    }).length;

    // Age of accounts
    const openDates = accountsRaw.map(a => {
      const d = String(a.Open_Date || "");
      if (d.length === 8) return new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`).getTime();
      return 0;
    }).filter(Boolean);
    const oldestMs = openDates.length ? Math.min(...openDates) : 0;
    let accountAge = "-";
    if (oldestMs) {
      const diffMs = Date.now() - oldestMs;
      const years = Math.floor(diffMs / (365.25 * 24 * 3600 * 1000));
      const months = Math.floor((diffMs % (365.25 * 24 * 3600 * 1000)) / (30.44 * 24 * 3600 * 1000));
      accountAge = `${years} year${years !== 1 ? "s" : ""} ${months} month${months !== 1 ? "s" : ""}`;
    }

    // Month columns for DPD Table: Dec down to Jan (12 to 1)
    const monthCols = [
      { num: 12, name: "Dec" },
      { num: 11, name: "Nov" },
      { num: 10, name: "Oct" },
      { num: 9, name: "Sep" },
      { num: 8, name: "Aug" },
      { num: 7, name: "Jul" },
      { num: 6, name: "Jun" },
      { num: 5, name: "May" },
      { num: 4, name: "Apr" },
      { num: 3, name: "Mar" },
      { num: 2, name: "Feb" },
      { num: 1, name: "Jan" },
    ];

    // Page Styles
    const pageStyle: React.CSSProperties = {
      width: "794px",
      minHeight: "1123px",
      padding: "30px 36px",
      fontFamily: "'Segoe UI', Arial, sans-serif",
      fontSize: "11px",
      color: "#1e293b",
      background: "#ffffff",
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "column",
    };

    const sectionTitle = (title: string) => (
      <div style={{
        background: "#0f2e59",
        color: "#ffffff",
        padding: "7px 12px",
        fontWeight: 700,
        fontSize: "12px",
        marginBottom: "10px",
        marginTop: "16px",
        borderRadius: "4px",
        letterSpacing: "0.2px"
      }}>
        {title}
      </div>
    );

    const tableHeaderStyle: React.CSSProperties = {
      background: "#f1f5f9",
      color: "#0f2e59",
      fontWeight: 700,
      fontSize: "10px",
      padding: "6px 8px",
      border: "1px solid #cbd5e1",
      textAlign: "left",
    };

    const tdStyle: React.CSSProperties = {
      padding: "6px 8px",
      border: "1px solid #e2e8f0",
      fontSize: "10px",
    };

    return (
      <div ref={ref} style={{ background: "#f8fafc", padding: "0", margin: "0 auto", width: "794px" }}>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE 1: Cover / Score & Summary (Exact match to requested theme)
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <ExperianLogo size={28} />
            <div style={{ textAlign: "right", fontSize: "10px", color: "#64748b", lineHeight: "1.5" }}>
              <div>Report Number (ECN) : <strong style={{ color: "#1e3a8a" }}>{reportNumber}</strong></div>
              <div>Report Date : <strong style={{ color: "#1e3a8a" }}>{fmtDate(reportDate)}</strong></div>
            </div>
          </div>

          <div style={{ textAlign: "center", margin: "14px 0 20px 0" }}>
            <div style={{ fontSize: "23px", fontWeight: 700, color: "#0f172a", marginBottom: "4px" }}>
              <span role="img" aria-label="wave" style={{ marginRight: "8px", fontSize: "23px" }}>👋</span>
              Hey {consumerName},
            </div>
            <div style={{ fontSize: "14px", color: "#475569", fontWeight: 500, marginBottom: "16px" }}>
              here is your Credit Report for {(() => {
                try {
                  const d = reportDateRaw ? new Date(reportDateRaw.length === 8 ? `${reportDateRaw.slice(0, 4)}-${reportDateRaw.slice(4, 6)}-${reportDateRaw.slice(6, 8)}` : reportDateRaw) : new Date();
                  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }).replace(" ", " '");
                } catch {
                  return "Nov '26";
                }
              })()}
            </div>

            <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", marginBottom: "12px" }}>
              <span style={{ fontSize: "9px", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px" }}>Powered by</span>
              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "1px" }}>
                <span style={{ fontSize: "16px", fontWeight: 800, color: "#1e3a8a", letterSpacing: "-0.4px" }}>experian</span>
                <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: "#0284c7", marginBottom: "4px" }}></span>
              </div>
            </div>

            <ExperianScoreGauge score={score} scoreLabel={scoreLabel} scoreColor={scoreColor} />

            <div style={{ maxWidth: "500px", margin: "14px auto 0 auto", fontSize: "12px", color: "#334155", lineHeight: "1.5", fontWeight: 500 }}>
              Your free credit report is a detailed analysis of your credit score and your credit accounts
            </div>
          </div>

          <div style={{ textAlign: "center", fontWeight: 800, fontSize: "16px", marginBottom: "14px", color: "#0f2e59" }}>
            Report Summary
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px" }}>
            {[
              { label: "Active Loans", value: activeLoans, sub: `Total loans: ${totalLoans}`, extra: `₹${fmtAmt(totalOutstandingLoans)} Outstanding` },
              { label: "Active Credit Cards", value: activeCCs, sub: `Total cards: ${totalCCs}`, extra: `₹${fmtAmt(totalCCOutstanding)} Outstanding` },
              { label: "Overdue Payments", value: `₹${fmtAmt(totalOverdue)}`, sub: "Outstanding amount past due date", extra: "" },
              { label: "Age of Accounts", value: accountAge, sub: "Since oldest account", extra: "" },
              { label: "Recent Enquiries", value: recentEnquiries, sub: "Last 3 months", extra: "" },
              { label: "Total Accounts", value: accountsRaw.length, sub: `${activeLoans + activeCCs} Active`, extra: "" },
            ].map((item, idx) => (
              <div key={idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "11px" }}>
                <div style={{ fontSize: "10px", color: "#64748b", marginBottom: "3px" }}>{item.label}</div>
                <div style={{ fontSize: "19px", fontWeight: 800, color: "#0f2e59" }}>{item.value}</div>
                <div style={{ fontSize: "9px", color: "#94a3b8", marginTop: "2px" }}>{item.sub}</div>
                {item.extra && <div style={{ fontSize: "9px", color: "#64748b", marginTop: "2px" }}>{item.extra}</div>}
              </div>
            ))}
          </div>

          <div style={{ flex: 1 }} />
          <PageFooter />
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE 2: Table of Contents
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <div style={{ fontSize: "17px", fontWeight: 700, color: "#0f2e59" }}>{firstName}'s Credit Information Report</div>
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              <span style={{ fontSize: "9px", color: "#64748b" }}>Powered by</span>
              <span style={{ fontSize: "13px", fontWeight: 800, color: "#1e3a8a" }}>experian</span>
            </div>
          </div>

          {sectionTitle("Table Of Contents")}
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px" }}>
            <thead>
              <tr>
                <th style={{ ...tableHeaderStyle, width: "60px", textAlign: "center" }}>Sr. No.</th>
                <th style={tableHeaderStyle}>Section</th>
              </tr>
            </thead>
            <tbody>
              {[
                "Credit Score & Report Summary",
                "Table Of Contents",
                "Credit Enquiries",
                "Summary: Credit Accounts",
                "Account Details (Personal Loans & Credit Cards)",
                "Contact Information & Bureau Legend"
              ].map((sec, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? "#f8fafc" : "white" }}>
                  <td style={{ ...tdStyle, textAlign: "center", fontWeight: 700, color: "#0f2e59" }}>{i + 1}</td>
                  <td style={{ ...tdStyle, fontWeight: 500 }}>{sec}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ marginTop: "28px", padding: "14px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "6px" }}>
            <div style={{ fontWeight: 700, fontSize: "11px", color: "#166534", marginBottom: "4px" }}>Understanding Your Experian Credit Score</div>
            <div style={{ fontSize: "10px", color: "#15803d", lineHeight: "1.5" }}>
              Experian Credit Scores range between 300 and 900. A score of 700 or above is considered good by most lenders, improving your chances of quick loan approvals and lower interest rates.
            </div>
          </div>

          <div style={{ flex: 1 }} />
          <PageFooter />
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE 3: Credit Enquiries
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
          {sectionTitle("Credit Enquiries")}
          <div style={{ fontSize: "10px", color: "#64748b", marginBottom: "12px" }}>
            This section lists institutions that have checked your credit report following a credit or loan application made by you.
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={tableHeaderStyle}>Date of Request</th>
                <th style={tableHeaderStyle}>Institution</th>
                <th style={tableHeaderStyle}>Enquiry Purpose</th>
                <th style={tableHeaderStyle}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {enquiriesRaw.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8", padding: "20px" }}>
                    No recent credit enquiries found in the last 36 months.
                  </td>
                </tr>
              ) : (
                enquiriesRaw.map((enq, i) => {
                  const amt = enq?.CAPS_Applicant_Details?.Amount_Financed || enq?.Amount_Financed || enq?.amount;
                  return (
                    <tr key={i} style={{ background: i % 2 === 0 ? "#f8fafc" : "white" }}>
                      <td style={tdStyle}>{fmtDate(String(enq.Date_of_Request_Non_Normalized || enq.date || ""))}</td>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>{String(enq.Subscriber_Name || enq.institution || "-")}</td>
                      <td style={tdStyle}>{String(enq.Enquiry_Reason || enq.purpose || "-")}</td>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>{amt ? `₹${fmtAmt(amt)}` : "-"}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          <div style={{ flex: 1 }} />
          <PageFooter />
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE 4: Summary: Credit Accounts
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
          {sectionTitle("Summary: Credit Accounts")}

          {/* Loans Table */}
          <div style={{ fontWeight: 700, fontSize: "11px", color: "#0f2e59", margin: "8px 0 6px 0" }}>Loans</div>
          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "16px" }}>
            <thead>
              <tr>
                <th style={tableHeaderStyle}>Lender</th>
                <th style={tableHeaderStyle}>Account Type</th>
                <th style={tableHeaderStyle}>Account No.</th>
                <th style={tableHeaderStyle}>Ownership</th>
                <th style={tableHeaderStyle}>Date Opened</th>
                <th style={tableHeaderStyle}>Status</th>
                <th style={tableHeaderStyle}>Last Update</th>
                <th style={tableHeaderStyle}>Loan Amount</th>
                <th style={tableHeaderStyle}>Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {accountsRaw.filter(a => !isCreditCard(String(a.Account_Type || ""))).length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>No active or past loans reported</td>
                </tr>
              ) : (
                accountsRaw.filter(a => !isCreditCard(String(a.Account_Type || ""))).map((a, i) => {
                  const status = getStatusLabel(String(a.Account_Status || ""), a.Date_Closed);
                  return (
                    <tr key={i} style={{ background: i % 2 === 0 ? "#f8fafc" : "white" }}>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>{String(a.Subscriber_Name || "-")}</td>
                      <td style={tdStyle}>{getAccountTypeLabel(String(a.Account_Type || ""))}</td>
                      <td style={tdStyle}>{String(a.Account_Number || "-")}</td>
                      <td style={tdStyle}>Individual</td>
                      <td style={tdStyle}>{fmtDate(String(a.Open_Date || ""))}</td>
                      <td style={tdStyle}>
                        <span style={{
                          padding: "2px 6px",
                          borderRadius: "10px",
                          fontSize: "8.5px",
                          fontWeight: 700,
                          background: status === "Active" ? "#dcfce7" : "#fee2e2",
                          color: status === "Active" ? "#16a34a" : "#dc2626"
                        }}>
                          {status}
                        </span>
                      </td>
                      <td style={tdStyle}>{fmtDate(String(a.Date_Reported || ""))}</td>
                      <td style={tdStyle}>₹{fmtAmt(a.Highest_Credit_or_Original_Loan_Amount)}</td>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>₹{fmtAmt(a.Current_Balance)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Credit Cards Table */}
          <div style={{ fontWeight: 700, fontSize: "11px", color: "#0f2e59", margin: "8px 0 6px 0" }}>Credit Cards</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={tableHeaderStyle}>Bank / Card Issuer</th>
                <th style={tableHeaderStyle}>Account Type</th>
                <th style={tableHeaderStyle}>Card Number</th>
                <th style={tableHeaderStyle}>Ownership</th>
                <th style={tableHeaderStyle}>Date Opened</th>
                <th style={tableHeaderStyle}>Status</th>
                <th style={tableHeaderStyle}>Last Update</th>
                <th style={tableHeaderStyle}>Credit Limit</th>
                <th style={tableHeaderStyle}>Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {accountsRaw.filter(a => isCreditCard(String(a.Account_Type || ""))).length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>No credit cards reported</td>
                </tr>
              ) : (
                accountsRaw.filter(a => isCreditCard(String(a.Account_Type || ""))).map((a, i) => {
                  const status = getStatusLabel(String(a.Account_Status || ""), a.Date_Closed);
                  return (
                    <tr key={i} style={{ background: i % 2 === 0 ? "#f8fafc" : "white" }}>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>{String(a.Subscriber_Name || "-")}</td>
                      <td style={tdStyle}>Credit Card</td>
                      <td style={tdStyle}>{String(a.Account_Number || "-")}</td>
                      <td style={tdStyle}>Individual</td>
                      <td style={tdStyle}>{fmtDate(String(a.Open_Date || ""))}</td>
                      <td style={tdStyle}>
                        <span style={{
                          padding: "2px 6px",
                          borderRadius: "10px",
                          fontSize: "8.5px",
                          fontWeight: 700,
                          background: status === "Active" ? "#dcfce7" : "#fee2e2",
                          color: status === "Active" ? "#16a34a" : "#dc2626"
                        }}>
                          {status}
                        </span>
                      </td>
                      <td style={tdStyle}>{fmtDate(String(a.Date_Reported || ""))}</td>
                      <td style={tdStyle}>₹{fmtAmt(a.Credit_Limit_Amount || a.Highest_Credit_or_Original_Loan_Amount)}</td>
                      <td style={{ ...tdStyle, fontWeight: 600 }}>₹{fmtAmt(a.Current_Balance)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          <div style={{ flex: 1 }} />
          <PageFooter />
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGES 5+: Account Details with Bank Card + DPD Matrix (Exact Match)
        ═════════════════════════════════════════════════════════════════════ */}
        {accountsRaw.length === 0 ? (
          <div className="experian-pdf-page" style={{ ...pageStyle }}>
            <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
            {sectionTitle("Account Details")}
            <div style={{ padding: "40px", textAlign: "center", color: "#94a3b8" }}>No account details available</div>
            <div style={{ flex: 1 }} />
            <PageFooter />
          </div>
        ) : (
          accountsRaw.map((acc, idx) => {
            const statusLabel = getStatusLabel(String(acc.Account_Status || ""), acc.Date_Closed);
            const isCC = isCreditCard(String(acc.Account_Type || ""));
            const { years, matrix } = parseAccountDPDMatrix(acc, reportDate);

            return (
              <div key={idx} className="experian-pdf-page" style={{ ...pageStyle }}>
                <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
                {sectionTitle(`Account Details (${idx + 1} of ${accountsRaw.length})`)}

                {/* Account Card Container matching User's Uploaded Image 2 */}
                <div style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "10px",
                  padding: "16px",
                  background: "#ffffff",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                  marginBottom: "16px"
                }}>
                  {/* Top Bank Name and Active Badge */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      {/* Bank Icon Badge */}
                      <div style={{
                        width: "30px",
                        height: "30px",
                        borderRadius: "6px",
                        background: "#0f2e59",
                        color: "#ffffff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 800,
                        fontSize: "13px"
                      }}>
                        {String(acc.Subscriber_Name || "B").charAt(0).toUpperCase()}
                      </div>
                      <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f2e59", letterSpacing: "0.2px" }}>
                        {String(acc.Subscriber_Name || "-")}
                      </span>
                    </div>

                    <span style={{
                      padding: "4px 14px",
                      borderRadius: "16px",
                      fontSize: "10px",
                      fontWeight: 700,
                      border: statusLabel === "Active" ? "1.5px solid #10b981" : "1.5px solid #ef4444",
                      color: statusLabel === "Active" ? "#059669" : "#dc2626",
                      background: statusLabel === "Active" ? "#ecfdf5" : "#fef2f2",
                    }}>
                      {statusLabel}
                    </span>
                  </div>

                  {/* Quick Meta Row */}
                  <div style={{
                    display: "flex",
                    gap: "18px",
                    padding: "8px 0 12px 0",
                    fontSize: "10px",
                    color: "#475569",
                    borderBottom: "1px solid #f1f5f9",
                    flexWrap: "wrap"
                  }}>
                    <span>Account Number: <strong style={{ color: "#0f2e59" }}>{String(acc.Account_Number || "-")}</strong></span>
                    <span style={{ color: "#cbd5e1" }}>|</span>
                    <span>Account type: <strong style={{ color: "#0f2e59" }}>{isCC ? "Credit Card" : getAccountTypeLabel(String(acc.Account_Type || ""))}</strong></span>
                    <span style={{ color: "#cbd5e1" }}>|</span>
                    <span>Account Status: <strong style={{ color: "#0f2e59" }}>{statusLabel}</strong></span>
                    <span style={{ color: "#cbd5e1" }}>|</span>
                    <span>Ownership: <strong style={{ color: "#0f2e59" }}>Individual</strong></span>
                  </div>

                  {/* Section Title: Account Details */}
                  <div style={{ textAlign: "center", fontWeight: 700, fontSize: "11px", color: "#0f2e59", margin: "10px 0 12px 0" }}>
                    Account Details
                  </div>

                  {/* Two Columns Grid: Left (Dates) & Right (Amounts) */}
                  <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1.9fr", gap: "12px", marginBottom: "16px" }}>
                    {/* Left Box: Dates */}
                    <div style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      padding: "10px 14px",
                      background: "#fafafa",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px"
                    }}>
                      {[
                        ["Account Opened Date", fmtDate(String(acc.Open_Date || ""))],
                        ["Account Closed Date", acc.Date_Closed ? fmtDate(String(acc.Date_Closed)) : "-"],
                        ["Last Bank Update", fmtDate(String(acc.Date_Reported || ""))],
                        ["Last Payment Date", acc.Date_of_Last_Payment ? fmtDate(String(acc.Date_of_Last_Payment)) : "-"],
                        ["Pay Start Date", fmtDate(String(acc.DateOfAddition || acc.Open_Date || ""))],
                        ["Pay End Date", acc.Date_Closed ? fmtDate(String(acc.Date_Closed)) : "-"],
                      ].map(([lbl, val], rIdx) => (
                        <div key={rIdx} style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                          <span style={{ color: "#64748b" }}>{lbl}</span>
                          <strong style={{ color: "#0f2e59" }}>{val}</strong>
                        </div>
                      ))}
                    </div>

                    {/* Right Box: Amounts & Rates */}
                    <div style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      padding: "10px 14px",
                      background: "#fafafa",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px"
                    }}>
                      {[
                        [
                          isCC ? "Credit Limit" : "Loan Amount",
                          `₹${fmtAmt(isCC ? (acc.Credit_Limit_Amount || acc.Highest_Credit_or_Original_Loan_Amount) : acc.Highest_Credit_or_Original_Loan_Amount)}`,
                          "Settlement Amount",
                          acc.Settlement_Amount ? `₹${fmtAmt(acc.Settlement_Amount)}` : "-"
                        ],
                        [
                          "Overdue Amount",
                          `₹${fmtAmt(acc.Amount_Past_Due)}`,
                          "EMI Amount",
                          acc.Scheduled_Monthly_Payment_Amount ? `₹${fmtAmt(acc.Scheduled_Monthly_Payment_Amount)}` : "-"
                        ],
                        [
                          "Written-Off Principal",
                          acc.Written_Off_Amt_Principal ? `₹${fmtAmt(acc.Written_Off_Amt_Principal)}` : "-",
                          "Outstanding Balance",
                          `₹${fmtAmt(acc.Current_Balance)}`
                        ],
                        [
                          "Written-Off Total Amount",
                          acc.Written_Off_Amt_Total ? `₹${fmtAmt(acc.Written_Off_Amt_Total)}` : "-",
                          "Actual Last Payment",
                          "-"
                        ],
                        [
                          "Interest Rate",
                          acc.Rate_of_Interest ? `${acc.Rate_of_Interest}%` : "-",
                          "Collateral",
                          String(acc.Type_of_Collateral || "-")
                        ],
                      ].map(([lbl1, val1, lbl2, val2], rIdx) => (
                        <div key={rIdx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "10px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>{lbl1}</span>
                            <strong style={{ color: "#0f2e59" }}>{val1}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span style={{ color: "#64748b" }}>{lbl2}</span>
                            <strong style={{ color: "#0f2e59" }}>{val2}</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* ───────────────────────────────────────────────────────────
                      DPD Matrix Table matching User's Uploaded Image 3
                  ─────────────────────────────────────────────────────────── */}
                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "12px" }}>
                    <div style={{ fontWeight: 700, fontSize: "11px", color: "#0f2e59", marginBottom: "8px" }}>
                      Payment History (Days Past Due)
                    </div>

                    <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #cbd5e1" }}>
                      <thead>
                        <tr style={{ background: "#f8fafc" }}>
                          <th style={{
                            padding: "6px 8px",
                            border: "1px solid #cbd5e1",
                            fontSize: "11px",
                            fontWeight: 800,
                            color: "#0369a1",
                            textAlign: "center",
                            width: "56px"
                          }}>
                            DPD
                          </th>
                          {monthCols.map(m => (
                            <th key={m.num} style={{
                              padding: "6px 2px",
                              border: "1px solid #cbd5e1",
                              fontSize: "10px",
                              fontWeight: 700,
                              color: "#0369a1",
                              textAlign: "center"
                            }}>
                              {m.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {years.map(yr => (
                          <tr key={yr} style={{ height: "34px" }}>
                            <td style={{
                              padding: "4px 8px",
                              border: "1px solid #cbd5e1",
                              fontSize: "11px",
                              fontWeight: 800,
                              color: "#0369a1",
                              textAlign: "center",
                              background: "#f8fafc"
                            }}>
                              {yr}
                            </td>
                            {monthCols.map(m => {
                              const cell = matrix[yr]?.[m.num];
                              return (
                                <td key={m.num} style={{
                                  border: "1px solid #cbd5e1",
                                  textAlign: "center",
                                  padding: "2px",
                                  background: "#ffffff"
                                }}>
                                  {cell ? (
                                    <div style={{
                                      width: "22px",
                                      height: "22px",
                                      borderRadius: "50%",
                                      background: cell.color,
                                      color: "#ffffff",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: "9px",
                                      fontWeight: 800,
                                      margin: "0 auto",
                                      boxShadow: "0 1px 2px rgba(0,0,0,0.15)"
                                    }}>
                                      {cell.dpd}
                                    </div>
                                  ) : null}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* DPD Legend matching user's colors */}
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "18px",
                      marginTop: "10px",
                      fontSize: "9px",
                      color: "#64748b",
                      flexWrap: "wrap"
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#16a34a" }} />
                        <span><strong>0:</strong> Paid on time</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#ea580c" }} />
                        <span><strong>1 - 89:</strong> Overdue (Days Past Due)</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#b91c1c" }} />
                        <span><strong>90+:</strong> Severe Delinquency</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <div style={{ width: "12px", height: "12px", border: "1px solid #cbd5e1", background: "#ffffff" }} />
                        <span>No reported record / Not opened</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ flex: 1 }} />
                <PageFooter />
              </div>
            );
          })
        )}

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE LAST: Contact Information & Legend
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          <PageHeader reportNumber={reportNumber} reportDate={reportDate} />
          {sectionTitle("Consumer Information")}

          <div style={{ border: "1px solid #cbd5e1", borderRadius: "6px", overflow: "hidden", marginBottom: "16px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr style={{ background: "#f8fafc" }}>
                  <td style={{ ...tdStyle, width: "160px", fontWeight: 700, color: "#0f2e59" }}>Full Name</td>
                  <td style={tdStyle}>{consumerName}</td>
                  <td style={{ ...tdStyle, width: "140px", fontWeight: 700, color: "#0f2e59" }}>Date of Birth</td>
                  <td style={tdStyle}>{fmtDate(dob)}</td>
                </tr>
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 700, color: "#0f2e59" }}>PAN Card</td>
                  <td style={tdStyle}>{pan || "-"}</td>
                  <td style={{ ...tdStyle, fontWeight: 700, color: "#0f2e59" }}>Mobile Number</td>
                  <td style={tdStyle}>{mobile || "-"}</td>
                </tr>
                <tr style={{ background: "#f8fafc" }}>
                  <td style={{ ...tdStyle, fontWeight: 700, color: "#0f2e59" }}>Email Address</td>
                  <td style={tdStyle} colSpan={3}>{email || "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {sectionTitle("Bureau Legend & Definitions")}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "9.5px", color: "#475569" }}>
            <div style={{ border: "1px solid #e2e8f0", padding: "10px", borderRadius: "6px" }}>
              <div style={{ fontWeight: 700, color: "#0f2e59", marginBottom: "4px" }}>Asset Classification Codes</div>
              <div>• <strong>STD (Standard):</strong> Paid within 90 days.</div>
              <div>• <strong>SMA (Special Mention Account):</strong> Due between 61-90 days.</div>
              <div>• <strong>SUB (Sub-Standard):</strong> Account delinquent for over 90 days.</div>
              <div>• <strong>DBT (Doubtful):</strong> Account remained sub-standard for 12 months.</div>
              <div>• <strong>LSS (Loss):</strong> Account identified as uncollectible.</div>
            </div>
            <div style={{ border: "1px solid #e2e8f0", padding: "10px", borderRadius: "6px" }}>
              <div style={{ fontWeight: 700, color: "#0f2e59", marginBottom: "4px" }}>Tips to Maintain a High Score</div>
              <div>• Pay all EMI and credit card bills before the due date.</div>
              <div>• Keep credit card utilization below 30% of total limit.</div>
              <div>• Maintain a healthy mix of secured and unsecured credit.</div>
              <div>• Avoid making multiple loan enquiries within a short window.</div>
            </div>
          </div>

          <div style={{ marginTop: "24px", padding: "12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: "9px", color: "#64748b", lineHeight: "1.5" }}>
            <strong>Notice & Disclaimer:</strong> This Credit Information Report is generated electronically based on data reported by member credit institutions to Experian India. FinHeal acts solely as an authorized facilitator. Experian does not endorse or approve loan applications; credit decisions rest entirely with lending institutions.
          </div>

          <div style={{ flex: 1 }} />
          <PageFooter />
        </div>

      </div>
    );
  }
);

ExperianBureauPdfTemplate.displayName = "ExperianBureauPdfTemplate";
