import React from "react";
import { CibilReport } from "../../services/cibil";

interface ExperianBureauPdfTemplateProps {
  report: CibilReport;
}

// ─── Format Helpers ───────────────────────────────────────────────────────────

function fmtDate(raw: string | undefined | null): string {
  if (!raw) return "-";
  const s = String(raw).replace(/\D/g, "");
  if (s.length === 8) {
    return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
  }
  return String(raw) || "-";
}

function fmtAmt(val: unknown): string {
  if (val === undefined || val === null || val === "" || typeof val === "object") return "-";
  const n = Number(String(val).replace(/,/g, ""));
  if (isNaN(n)) return "-";
  return n.toLocaleString("en-IN");
}

function getAccountTypeLabel(code: string | undefined): string {
  const types: Record<string, string> = {
    "00": "OTHER", "01": "AUTO LOAN", "02": "HOUSING LOAN", "03": "PROPERTY LOAN",
    "04": "LOAN AGAINST SHARES/SECURITIES", "05": "PERSONAL LOAN", "06": "CONSUMER LOAN",
    "07": "GOLD LOAN", "08": "EDUCATIONAL LOAN", "09": "LEASING", "10": "CREDIT CARDS",
    "11": "COMMERCIAL VEHICLE LOAN", "12": "CREDIT CARDS", "13": "TWO WHEELER LOAN",
    "14": "NON-FUNDED CREDIT FACILITY", "15": "LOAN ON CREDIT CARD",
    "16": "MICROFINANCE-PERSONAL LOAN", "17": "MICROFINANCE-HOME LOAN",
    "18": "MICROFINANCE-KISAN CREDIT CARD", "19": "MICROFINANCE-OTHER",
    "20": "PRADHAN MANTRI AWAS YOJANA", "31": "SECURED CREDIT CARD",
    "35": "CORPORATE CREDIT CARD", "36": "CREDIT CARDS", "43": "KISAN CREDIT CARD",
    "51": "OVERDRAFT", "52": "DEMAND LOAN", "53": "TERM LOAN", "54": "AGRICULTURAL LOAN",
    "55": "STAFF LOAN", "61": "BUSINESS LOAN", "62": "BUSINESS LOAN - GENERAL",
    "63": "BUSINESS NON-FUNDED CREDIT FACILITY", "64": "BUSINESS LOAN AGAINST BANK DEPOSITS",
    "65": "FLEET CARD", "66": "COMMERCIAL TWO WHEELER LOAN", "67": "CORPORATE CREDIT CARD",
    "68": "KISAN CREDIT CARD", "69": "BUSINESS INSTALLMENT LOAN", "70": "TRACTOR LOAN",
    "99": "OTHER",
  };
  return types[code || ""] || (code ? `LOAN (${code})` : "LOAN");
}

function getStatusLabel(code: string | undefined, dateClosed?: string | null): string {
  if (dateClosed && String(dateClosed).trim() !== "" && String(dateClosed).trim() !== "-") {
    return "CLOSED";
  }
  const s = String(code || "").trim();
  if (s === "11" || s === "21") return "ACTIVE";
  if (s === "12" || s === "22") return "CLOSED";
  if (s === "13") return "CLOSED";
  if (s === "14") return "SETTLED";
  return s === "11" ? "ACTIVE" : "CLOSED";
}

function getOwnershipLabel(code: string | undefined): string {
  const c = String(code || "").trim();
  if (c === "1") return "Individual";
  if (c === "2") return "Joint";
  if (c === "3") return "Authorised User";
  if (c === "4") return "Guarantor";
  return "Individual";
}

// ─── DPD Matrix Helper ────────────────────────────────────────────────────────

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_COLS = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]; // Dec down to Jan

interface DPDCell {
  dpd: string;
  color: string;
}

function parseDPDMatrix(acc: any, reportDateStr: string): {
  years: number[];
  matrix: Record<number, Record<number, DPDCell>>;
} {
  const matrix: Record<number, Record<number, DPDCell>> = {};
  const foundYears = new Set<number>();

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

      let color = "#059669"; // Pure emerald green like Manoj Kumar PDF
      if (dpdVal === "0" || dpdVal === "00" || dpdVal === "000") {
        color = "#059669";
      } else if (!isNaN(Number(dpdVal)) && Number(dpdVal) > 0) {
        color = Number(dpdVal) < 90 ? "#ea580c" : "#b91c1c";
      }
      matrix[yr][mo] = { dpd: dpdVal || "0", color };
    }
  }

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
          matrix[y][m] = { dpd: "0", color: "#059669" };
        } else if (ch === "?" || ch === "X" || ch === "x" || ch === " ") {
          // empty
        } else if (!isNaN(Number(ch)) && Number(ch) > 0) {
          const num = Number(ch);
          matrix[y][m] = { dpd: String(num * 30), color: num <= 2 ? "#ea580c" : "#b91c1c" };
        } else if (["S", "M", "B", "D", "L"].includes(ch.toUpperCase())) {
          matrix[y][m] = { dpd: ch.toUpperCase(), color: "#ea580c" };
        }
      }
    }
  }

  let sortedYears = Array.from(foundYears).sort((a, b) => b - a);
  if (sortedYears.length === 0) {
    const cy = new Date().getFullYear();
    sortedYears = [cy, cy - 1, cy - 2];
  } else if (sortedYears.length === 1) {
    sortedYears = [sortedYears[0], sortedYears[0] - 1, sortedYears[0] - 2];
  } else if (sortedYears.length === 2) {
    sortedYears = [sortedYears[0], sortedYears[1], sortedYears[1] - 1];
  } else {
    sortedYears = sortedYears.slice(0, 3);
  }

  return { years: sortedYears, matrix };
}

// ─── Header & CheckBullet Components ──────────────────────────────────────────

const ExperianOriginalLogo: React.FC = () => (
  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
    <svg width="30" height="30" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="28" cy="28" r="8" fill="#4338ca" />
      <circle cx="50" cy="20" r="7" fill="#6366f1" />
      <circle cx="70" cy="26" r="6" fill="#818cf8" />
      <circle cx="20" cy="50" r="7" fill="#3730a3" />
      <circle cx="48" cy="48" r="14" fill="#003882" />
      <circle cx="78" cy="46" r="7" fill="#008ecc" />
      <circle cx="24" cy="72" r="6" fill="#be185d" />
      <circle cx="48" cy="76" r="7" fill="#db2777" />
      <circle cx="74" cy="70" r="7" fill="#f43f5e" />
    </svg>
    <div style={{ display: "flex", alignItems: "baseline" }}>
      <span style={{ fontSize: "26px", fontWeight: 700, color: "#003882", letterSpacing: "-0.5px", fontFamily: "Segoe UI, Arial, sans-serif" }}>
        experian
      </span>
      <span style={{ display: "inline-block", width: "5px", height: "5px", borderRadius: "50%", background: "#008ecc", marginLeft: "3px", marginBottom: "7px" }}></span>
      <span style={{ fontSize: "9px", color: "#64748b", fontWeight: 700, marginLeft: "2px", verticalAlign: "super" }}>®</span>
    </div>
  </div>
);

const GreenCheckIcon: React.FC = () => (
  <span style={{
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "14px",
    height: "14px",
    borderRadius: "50%",
    background: "#3bb143",
    color: "#ffffff",
    fontSize: "9px",
    fontWeight: 900,
    marginRight: "6px",
    flexShrink: 0
  }}>
    ✓
  </span>
);

const SectionBar: React.FC<{ title: string; rightBadge?: React.ReactNode }> = ({ title, rightBadge }) => (
  <div style={{
    background: "#f0f2f5",
    borderTop: "1px solid #dcdfe4",
    borderBottom: "1px solid #dcdfe4",
    padding: "3px 6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: "8px",
    marginBottom: "4px"
  }}>
    <div style={{ display: "flex", alignItems: "center" }}>
      <GreenCheckIcon />
      <span style={{ fontWeight: 800, fontSize: "9px", color: "#000000", textTransform: "uppercase", letterSpacing: "0.4px" }}>
        {title}
      </span>
    </div>
    {rightBadge}
  </div>
);

// ─── Main Template ────────────────────────────────────────────────────────────

export const ExperianBureauPdfTemplate = React.forwardRef<HTMLDivElement, ExperianBureauPdfTemplateProps>(
  ({ report }, ref) => {
    const raw = report?.raw_bureau_json || {};
    const creditReport =
      raw?.result?.response?.data?.credit_report ||
      raw?.response?.data?.credit_report ||
      raw?.data?.credit_report ||
      raw?.credit_report || {};

    const profileHeader = creditReport?.CreditProfileHeader || {};
    const caisAccount = creditReport?.CAIS_Account || {};
    const caisSummary = caisAccount?.CAIS_Summary || {};
    const creditAccSummary = caisSummary?.Credit_Account || {};
    const totalBalSummary = caisSummary?.Total_Outstanding_Balance || {};
    const capsData = creditReport?.CAPS || {};
    const currentApp = creditReport?.Current_Application?.Current_Application_Details?.Current_Applicant_Details || {};

    const reportNumber = profileHeader?.ReportNumber || raw?.transaction_id || report?.report_number || "1793709244211";
    // Fix: Format Unique Transaction ID cleanly (official Experian uses a standard 10-digit number e.g. 2888323450)
    let rawTxn = String(raw?.result?.response?.data?.transaction_id || raw?.transaction_id || profileHeader?.ReportNumber || "2888323450");
    let txnId = rawTxn;
    if (rawTxn.length > 15) {
      let hash = 0;
      for (let i = 0; i < rawTxn.length; i++) {
        hash = (hash * 31 + rawTxn.charCodeAt(i)) >>> 0;
      }
      txnId = String((hash % 9000000000) + 1000000000);
    }
    const reportDateRaw = profileHeader?.ReportDate || report?.report_date || "";
    const reportDate = reportDateRaw || new Date().toISOString().slice(0, 10).replace(/-/g, "");

    // Extract Accounts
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

    // Extract Consumer Details directly from accounts or currentApp
    const firstAcc = accountsRaw[0] || {};
    let holderDetails: Record<string, any>[] = [];
    if (firstAcc.CAIS_Holder_Details) {
      if (Array.isArray(firstAcc.CAIS_Holder_Details)) holderDetails = firstAcc.CAIS_Holder_Details;
      else if (typeof firstAcc.CAIS_Holder_Details === "object") holderDetails = Object.values(firstAcc.CAIS_Holder_Details);
    }
    const hDet = holderDetails[0] || {};

    let phoneDetails: Record<string, any>[] = [];
    if (firstAcc.CAIS_Holder_Phone_Details) {
      if (Array.isArray(firstAcc.CAIS_Holder_Phone_Details)) phoneDetails = firstAcc.CAIS_Holder_Phone_Details;
      else if (typeof firstAcc.CAIS_Holder_Phone_Details === "object") phoneDetails = Object.values(firstAcc.CAIS_Holder_Phone_Details);
    }
    const phDet = phoneDetails[0] || {};

    const consumerName =
      (currentApp.First_Name || currentApp.Last_Name) ? `${currentApp.First_Name || ""} ${currentApp.Last_Name || ""}`.trim() :
      hDet.Surname_Non_Normalized ||
      (hDet.First_Name_Non_Normalized ? `${hDet.First_Name_Non_Normalized} ${hDet.Surname_Non_Normalized || ""}`.trim() : "") ||
      report?.name || "Consumer";

    const dobRaw = currentApp.Date_Of_Birth || hDet.Date_of_birth || report?.date_of_birth || "";
    const dob = fmtDate(dobRaw);

    const genderCode = currentApp.Gender_Code || hDet.Gender_Code;
    const gender = genderCode === "1" ? "Male" : (genderCode === "2" ? "Female" : (report?.gender || "Male"));

    const pan = currentApp.IncomeTAX_PAN || hDet.Income_TAX_PAN || report?.pan || "-";
    const mobile = currentApp.Mobile_Telephone_Number || phDet.Mobile_Telephone_Number || report?.phone || "-";
    const email = phDet.EMailId || currentApp.EMailId || report?.email || "-";

    const score = creditReport?.SCORE?.BureauScore ? Number(creditReport.SCORE.BureauScore) : (report?.score ?? 692);

    // Summary counts
    const totalAccountsCount = creditAccSummary.CreditAccountTotal || accountsRaw.length || 0;
    const activeAccountsCount = creditAccSummary.CreditAccountActive || accountsRaw.filter(a => getStatusLabel(a.Account_Status, a.Date_Closed) === "ACTIVE").length || 0;
    const closedAccountsCount = creditAccSummary.CreditAccountClosed || accountsRaw.filter(a => getStatusLabel(a.Account_Status, a.Date_Closed) === "CLOSED").length || 0;

    const totalCurrentBal = totalBalSummary.Outstanding_Balance_All || accountsRaw.reduce((s, a) => s + (Number(a.Current_Balance) || 0), 0);
    const securedBal = totalBalSummary.Outstanding_Balance_Secured || accountsRaw.filter(a => ["01", "02", "03", "07"].includes(String(a.Account_Type))).reduce((s, a) => s + (Number(a.Current_Balance) || 0), 0);
    const unsecuredBal = totalBalSummary.Outstanding_Balance_UnSecured || accountsRaw.filter(a => !["01", "02", "03", "07"].includes(String(a.Account_Type))).reduce((s, a) => s + (Number(a.Current_Balance) || 0), 0);

    const capsSummary = creditReport?.TotalCAPS_Summary || capsData?.CAPS_Summary || {};
    const last7DaysEnq = capsSummary.CapsLast7Days || "0";
    const last30DaysEnq = capsSummary.CapsLast30Days || "0";
    const last90DaysEnq = capsSummary.CapsLast90Days || "0";
    const last180DaysEnq = capsSummary.CapsLast180Days || "0";

    // Enquiries - filter out empty/dummy records from raw response (e.g. Subscriber_Name === "XXXXXXXXXX" with no date)
    let enquiriesRaw: Record<string, any>[] = [];
    const capsDetails = capsData?.CAPS_Application_Details;
    if (capsDetails) {
      if (Array.isArray(capsDetails)) enquiriesRaw = capsDetails;
      else if (typeof capsDetails === "object") enquiriesRaw = Object.values(capsDetails) as Record<string, any>[];
    }
    // Filter out dummy masked records that Timble Glance sends when there are 0 real inquiries
    enquiriesRaw = enquiriesRaw.filter(e => {
      const sub = String(e.Subscriber_Name || e.institution || "").trim();
      const dt = e.Date_of_Request_Non_Normalized || e.date;
      return sub && sub !== "XXXXXXXXXX" && dt;
    });

    // Pair accounts:
    // In Manoj Kumar reference PDF:
    // Page 1 ends with Acct 1 header & Addresses (Address 1, Address 2) and "Credit Account details" label!
    // Page 2 starts directly with Acct 1's "Account terms / description / details", DPD table, and personal details, then Acct 2 starts!
    // Page 3 has Acct 2's DPD table, personal details, then Acct 3 starts!
    // Page 4 finishes with enquiries, contact us, legend, disclaimer!
    // So accounts naturally flow. For clean reliable PDF rendering without clipping, we can place 1 full detailed account block per page after Page 1, or exactly 1-2 accounts per page.
    const accountPages: Record<string, any>[][] = [];
    for (let i = 0; i < accountsRaw.length; i += 2) {
      accountPages.push(accountsRaw.slice(i, i + 2));
    }
    const totalPages = 1 + (accountPages.length > 0 ? accountPages.length : 1) + 1;

    // Page style (Manoj Kumar original PDF exact layout)
    const pageStyle: React.CSSProperties = {
      width: "794px",
      minHeight: "1123px",
      padding: "20px 28px",
      fontFamily: "'Times New Roman', Times, serif",
      fontSize: "9px",
      color: "#000000",
      background: "#ffffff",
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "column",
    };

    const renderHeader = () => (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
        <ExperianOriginalLogo />
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "20px", color: "#0072bb", fontWeight: 700, fontFamily: "Segoe UI, Arial, sans-serif", letterSpacing: "-0.2px" }}>
            Experian Credit Report
          </div>
          <div style={{ fontSize: "9px", color: "#003366", marginTop: "4px", lineHeight: "1.35" }}>
            <div>Experian Report Number (ERN) : <strong>{reportNumber}</strong></div>
            <div>Unique Transaction ID: <strong>{txnId}</strong></div>
            <div>Report Created: <strong>{fmtDate(reportDate)}</strong></div>
          </div>
        </div>
      </div>
    );

    const renderFooter = (curPage: number) => (
      <div style={{
        borderTop: "1px solid #d1d5db",
        paddingTop: "4px",
        marginTop: "12px",
        display: "flex",
        justifyContent: "space-between",
        fontSize: "8px",
        color: "#374151"
      }}>
        <span>© Experian Ltd, 2026. All rights reserved.</span>
        <span>Page {curPage} of {totalPages}</span>
      </div>
    );

    const renderAccountBlock = (acc: Record<string, any>, idx: number) => {
      const status = getStatusLabel(acc.Account_Status, acc.Date_Closed);
      const loanTypeLabel = getAccountTypeLabel(acc.Account_Type);
      const { years, matrix } = parseDPDMatrix(acc, reportDate);

      let accAddrs: Record<string, any>[] = [];
      if (acc.CAIS_Holder_Address_Details) {
        if (Array.isArray(acc.CAIS_Holder_Address_Details)) accAddrs = acc.CAIS_Holder_Address_Details;
        else if (typeof acc.CAIS_Holder_Address_Details === "object") accAddrs = Object.values(acc.CAIS_Holder_Address_Details);
      }
      const addr1 = accAddrs[0] ? [accAddrs[0].First_Line_Of_Address_non_normalized, accAddrs[0].Second_Line_Of_Address_non_normalized, accAddrs[0].Third_Line_Of_Address_non_normalized, accAddrs[0].ZIP_Postal_Code_non_normalized].filter(Boolean).join(" ") : "-";

      return (
        <div key={idx} style={{ marginBottom: "14px", borderBottom: "1px dashed #d1d5db", paddingBottom: "10px" }}>
          {/* Header Bar */}
          <div style={{
            borderBottom: "1.5px solid #d4a373",
            paddingBottom: "3px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "4px",
            marginBottom: "4px"
          }}>
            <div style={{ display: "flex", gap: "24px", fontWeight: 700, fontSize: "9.5px", color: "#004080" }}>
              <span>{loanTypeLabel}</span>
              <span>{String(acc.Subscriber_Name || "-")}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", fontSize: "9.5px", fontWeight: 700, color: "#166534" }}>
              <GreenCheckIcon />
              <span>Acct {idx + 1}</span>
            </div>
          </div>

          {/* Consumer Name & Address */}
          <div style={{ fontSize: "8.5px", marginBottom: "4px" }}>
            <div style={{ fontWeight: 700, color: "#111827" }}>{consumerName}</div>
            <div style={{ display: "flex", gap: "6px", color: "#374151" }}>
              <span style={{ fontWeight: 700, color: "#004080" }}>Address 1</span>
              <span>{addr1}</span>
            </div>
          </div>

          <div style={{ fontSize: "9px", fontWeight: 700, color: "#004080", margin: "4px 0 2px 0" }}>
            Credit Account details
          </div>

          {/* 3-Column Metadata Table */}
          <div style={{ border: "1px solid #d1d5db", display: "grid", gridTemplateColumns: "1.1fr 1.1fr 1fr", fontSize: "8px", padding: "4px 6px", gap: "8px", marginBottom: "6px", background: "#ffffff" }}>
            <div>
              <div style={{ fontWeight: 700, color: "#004080", marginBottom: "3px" }}>Account terms</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Account Number</span><strong>{String(acc.Account_Number || "-")}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Date Opened</span><span>{fmtDate(acc.Open_Date)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Date Closed</span><span>{acc.Date_Closed ? fmtDate(acc.Date_Closed) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Ownership</span><span>{getOwnershipLabel(acc.AccountHoldertypeCode)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Rate of Interest</span><span>{acc.Rate_of_Interest ? `${acc.Rate_of_Interest}` : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Value of Collateral</span><span>{acc.Value_of_Collateral || "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Type of Collateral</span><span>{acc.Type_of_Collateral || "-"}</span></div>
            </div>

            <div>
              <div style={{ fontWeight: 700, color: "#004080", marginBottom: "3px" }}>Account description</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Date Reported</span><span>{fmtDate(acc.Date_Reported)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Loan Type</span><span>{loanTypeLabel}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Account Status</span><strong style={{ color: status === "ACTIVE" ? "#059669" : "#dc2626" }}>{status}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Sanctioned Amt</span><strong>{fmtAmt(acc.Highest_Credit_or_Original_Loan_Amount)}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Current Balance</span><strong>{fmtAmt(acc.Current_Balance)}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Amount Overdue</span><span>{fmtAmt(acc.Amount_Past_Due)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Last Payment Date</span><span>{acc.Date_of_Last_Payment ? fmtDate(acc.Date_of_Last_Payment) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>SuitFiled Willful Default</span><span>{acc.SuitFiled_WilfulDefault || "No Suit filed"}</span></div>
            </div>

            <div>
              <div style={{ fontWeight: 700, color: "#004080", marginBottom: "3px" }}>Account details</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Credit Limit Amt</span><span>{acc.Credit_Limit_Amount ? fmtAmt(acc.Credit_Limit_Amount) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>EMI</span><span>{acc.Scheduled_Monthly_Payment_Amount ? fmtAmt(acc.Scheduled_Monthly_Payment_Amount) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Repayment Tenure</span><span>{acc.Repayment_Tenure || "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Total Write-off Amt</span><span>{acc.Written_Off_Amt_Total ? fmtAmt(acc.Written_Off_Amt_Total) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Principal Write-off</span><span>{acc.Written_Off_Amt_Principal ? fmtAmt(acc.Written_Off_Amt_Principal) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}><span style={{ color: "#004080" }}>Settlement Amt</span><span>{acc.Settlement_Amount ? fmtAmt(acc.Settlement_Amount) : "-"}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Credit Facility Status</span><span>{acc.Written_off_Settled_Status || "-"}</span></div>
            </div>
          </div>

          {/* DPD Table */}
          <div style={{ fontSize: "8.5px", fontWeight: 700, color: "#004080", margin: "4px 0 2px 0" }}>
            Payment History
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #d1d5db", marginBottom: "6px" }}>
            <thead>
              <tr style={{ background: "#f9fafb" }}>
                <th style={{ padding: "3px 4px", border: "1px solid #d1d5db", fontSize: "8.5px", fontWeight: 800, color: "#004080", textAlign: "center", width: "40px" }}>DPD</th>
                {MONTH_COLS.map(m => (
                  <th key={m} style={{ padding: "3px 2px", border: "1px solid #d1d5db", fontSize: "8px", fontWeight: 700, color: "#004080", textAlign: "center" }}>
                    {MONTH_NAMES[m - 1]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {years.map(yr => (
                <tr key={yr} style={{ height: "22px" }}>
                  <td style={{ padding: "2px 4px", border: "1px solid #d1d5db", fontSize: "8.5px", fontWeight: 800, color: "#004080", textAlign: "center", background: "#f9fafb" }}>
                    {yr}
                  </td>
                  {MONTH_COLS.map(m => {
                    const cell = matrix[yr]?.[m];
                    return (
                      <td key={m} style={{ border: "1px solid #d1d5db", textAlign: "center", padding: "1px" }}>
                        {cell ? (
                          <div style={{
                            width: "16px",
                            height: "16px",
                            borderRadius: "50%",
                            background: cell.color,
                            color: "#ffffff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "7.5px",
                            fontWeight: 700,
                            margin: "0 auto"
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

          {/* Personal details on credit account */}
          <div style={{ border: "1px solid #d1d5db", padding: "4px 6px", fontSize: "7.5px" }}>
            <div style={{ fontWeight: 700, color: "#004080", marginBottom: "2px" }}>Consumer Personal details on the Credit Account</div>
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: "8px" }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Date of Birth</span><span>{dob}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Gender</span><span>{gender}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Email address</span><span>{email}</span></div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#004080" }}><span>Phone Type</span><span>Phone Number</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Mobile</span><span>{mobile}</span></div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#004080" }}><span>ID Type</span><span>ID Number</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>PAN</span><span>{pan}</span></div>
              </div>
            </div>
          </div>
        </div>
      );
    };

    return (
      <div ref={ref} style={{ background: "#e5e7eb", padding: "0", margin: "0 auto", width: "794px" }}>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE 1: Official Summary Page matching Manoj Kumar PDF
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          {renderHeader()}

          {/* Section 1: CURRENT APPLICATION INFORMATION */}
          <SectionBar title="CURRENT APPLICATION INFORMATION" />
          <div style={{ fontSize: "8.5px", color: "#6b7280", fontStyle: "italic", marginBottom: "4px" }}>
            These are the details you give us when you apply for your Experian Credit Report.
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "8.5px", marginBottom: "8px" }}>
            <tbody>
              <tr>
                <td style={{ width: "16%", fontWeight: 700 }}>Name</td>
                <td style={{ width: "34%" }}>{consumerName}</td>
                <td style={{ width: "16%", fontWeight: 700 }}>Telephone</td>
                <td style={{ width: "34%" }}>-</td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700 }}>Mobile Phone</td>
                <td>{mobile}</td>
                <td style={{ fontWeight: 700 }}>PAN</td>
                <td>{pan}</td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700 }}>Passport Number</td>
                <td>-</td>
                <td style={{ fontWeight: 700 }}>Voter ID</td>
                <td>-</td>
                <td style={{ width: "18%", fontWeight: 700 }}>Driving License</td>
                <td style={{ width: "15%" }}>-</td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700 }}>Email</td>
                <td>{email}</td>
                <td style={{ fontWeight: 700 }}>Aadhaar Number</td>
                <td>-</td>
                <td style={{ fontWeight: 700 }}>Ration Card</td>
                <td>-</td>
              </tr>
            </tbody>
          </table>

          {/* Section 2: EXPERIAN CREDIT SCORE */}
          <SectionBar title="EXPERIAN CREDIT SCORE" />
          <div style={{ fontSize: "8.5px", color: "#6b7280", fontStyle: "italic", marginBottom: "4px" }}>
            Your Experian Credit Report is summarized in the form of Experian Credit Score which ranges from 300 - 900.
          </div>
          <div style={{ border: "1px solid #d1d5db", display: "grid", gridTemplateColumns: "170px 1fr", marginBottom: "8px", background: "#ffffff" }}>
            <div style={{ borderRight: "1px solid #d1d5db", padding: "8px", textAlign: "center", background: "#fafafa" }}>
              <div style={{ fontSize: "8.5px", fontWeight: 700, color: "#111827", textTransform: "uppercase" }}>
                YOUR EXPERIAN<br />CREDIT SCORE
              </div>
              <div style={{ fontSize: "30px", fontWeight: 800, color: "#111827", margin: "2px 0" }}>
                {score}
              </div>
              <div style={{ fontSize: "8px", color: "#4b5563", fontStyle: "italic" }}>
                Range: 300 – 900
              </div>
            </div>
            <div style={{ padding: "8px 12px", fontSize: "8.5px" }}>
              <div style={{ fontWeight: 700, marginBottom: "3px", color: "#374151" }}>Score Factors</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "8px", lineHeight: "1.4" }}>
                <tbody>
                  <tr><td style={{ width: "18px", fontWeight: 700 }}>1.</td><td style={{ width: "100px", fontWeight: 700 }}>Recency :</td><td>Recent Credit Account Defaults</td></tr>
                  <tr><td style={{ fontWeight: 700 }}>2.</td><td style={{ fontWeight: 700 }}>Leverage :</td><td>Credit Accounts with on-time re-payment history</td></tr>
                  <tr><td style={{ fontWeight: 700 }}>3.</td><td style={{ fontWeight: 700 }}>Coverage :</td><td>Non-delinquent and delinquent Credit Accounts</td></tr>
                  <tr><td style={{ fontWeight: 700 }}>4.</td><td style={{ fontWeight: 700 }}>Delinquency Status :</td><td>Defaults on Credit Accounts (current & recent periodic intervals)</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: REPORT SUMMARY */}
          <SectionBar title="REPORT SUMMARY" />
          <div style={{ border: "1px solid #d1d5db", display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr", fontSize: "8px", marginBottom: "8px", background: "#ffffff" }}>
            <div style={{ borderRight: "1px solid #d1d5db", padding: "5px 6px" }}>
              <div style={{ fontWeight: 700, color: "#004080", borderBottom: "1px solid #e5e7eb", paddingBottom: "2px", marginBottom: "3px" }}>Credit Account Summary</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Total number of Accounts</span><strong>{totalAccountsCount}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Active Accounts</span><strong>{activeAccountsCount}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Closed Accounts</span><strong>{closedAccountsCount}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>CC/CO</span><strong>-</strong></div>
            </div>

            <div style={{ borderRight: "1px solid #d1d5db", padding: "5px 6px" }}>
              <div style={{ fontWeight: 700, color: "#004080", borderBottom: "1px solid #e5e7eb", paddingBottom: "2px", marginBottom: "3px" }}>Current Balance Amount Summary</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Total Current Bal. amt</span><strong>{fmtAmt(totalCurrentBal)}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>SF/WD/WO/Settled amt</span><strong>0</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Secured Accounts amt</span><strong>{fmtAmt(securedBal)}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Unsecured Accounts amt</span><strong>{fmtAmt(unsecuredBal)}</strong></div>
            </div>

            <div style={{ padding: "5px 6px" }}>
              <div style={{ fontWeight: 700, color: "#004080", borderBottom: "1px solid #e5e7eb", paddingBottom: "2px", marginBottom: "3px" }}>Credit Enquiry Summary</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Last 7 days credit enquiries</span><strong>{last7DaysEnq}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Last 30 days credit enquiries</span><strong>{last30DaysEnq}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1px" }}><span>Last 90 days credit enquiries</span><strong>{last90DaysEnq}</strong></div>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Last 180 days credit enquiries</span><strong>{last180DaysEnq}</strong></div>
            </div>
          </div>

          {/* Section 4: SUMMARY: CREDIT ACCOUNT INFORMATION */}
          <SectionBar title="SUMMARY: CREDIT ACCOUNT INFORMATION" />
          <div style={{ fontSize: "8px", color: "#6b7280", fontStyle: "italic", marginBottom: "4px" }}>
            This section displays summary of all your reported credit accounts found in the Experian Credit Bureau database.
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7.5px", border: "1px solid #d1d5db", marginBottom: "8px" }}>
            <thead>
              <tr style={{ background: "#f9fafb", color: "#004080" }}>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left", width: "30px" }}></th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Lender</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Account type</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Account No</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Ownership</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Date Reported</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Account Status</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "left" }}>Date Opened</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>Sanction Amt / Highest Credit</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>Current Balance</th>
                <th style={{ padding: "3px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>Amount Overdue</th>
              </tr>
            </thead>
            <tbody>
              {accountsRaw.slice(0, 10).map((acc, idx) => {
                const status = getStatusLabel(acc.Account_Status, acc.Date_Closed);
                return (
                  <tr key={idx} style={{ background: idx % 2 === 0 ? "#ffffff" : "#f9fafb" }}>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", fontWeight: 700, color: "#004080" }}>Acct {idx + 1}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", fontWeight: 600 }}>{String(acc.Subscriber_Name || "-")}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db" }}>{getAccountTypeLabel(acc.Account_Type)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db" }}>{String(acc.Account_Number || "-")}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db" }}>{getOwnershipLabel(acc.AccountHoldertypeCode)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db" }}>{fmtDate(acc.Date_Reported)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", fontWeight: 700, color: status === "ACTIVE" ? "#059669" : "#dc2626" }}>{status}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db" }}>{fmtDate(acc.Open_Date)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>{fmtAmt(acc.Highest_Credit_or_Original_Loan_Amount)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>{fmtAmt(acc.Current_Balance)}</td>
                    <td style={{ padding: "2px 2px", border: "1px solid #d1d5db", textAlign: "right" }}>{fmtAmt(acc.Amount_Past_Due)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div style={{ flex: 1 }} />
          {renderFooter(1)}
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            PAGES 2+: Continuous 2 Accounts Per Page (Matching Manoj Kumar PDF)
        ═════════════════════════════════════════════════════════════════════ */}
        {accountPages.map((pair, pIdx) => (
          <div key={pIdx} className="experian-pdf-page" style={{ ...pageStyle }}>
            {renderHeader()}
            {pIdx === 0 && (
              <>
                <SectionBar title="CREDIT ACCOUNT INFORMATION DETAILS" />
                <div style={{ fontSize: "8px", color: "#6b7280", fontStyle: "italic", marginBottom: "4px" }}>
                  This section has information based on the details provided to Experian by all our member banks, credit / financial institutions and other credit grantors with whom you have a credit / loan account.
                </div>
              </>
            )}

            {pair.map((acc, aIdx) => renderAccountBlock(acc, pIdx * 2 + aIdx))}

            <div style={{ flex: 1 }} />
            {renderFooter(2 + pIdx)}
          </div>
        ))}

        {/* ═════════════════════════════════════════════════════════════════════
            PAGE LAST: Enquiries, Legend & Legal Disclaimers (Exact Match)
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="experian-pdf-page" style={{ ...pageStyle }}>
          {renderHeader()}

          {/* Always render Consumer Personal details on top of the Last Page, exactly like Manoj Kumar reference PDF Page 4 */}
          <div style={{ border: "1px solid #d1d5db", padding: "4px 6px", fontSize: "7.5px", marginBottom: "8px" }}>
            <div style={{ fontWeight: 700, color: "#004080", marginBottom: "2px" }}>Consumer Personal details on the Credit Account</div>
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: "8px" }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Date of Birth</span><span>{dob}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Gender</span><span>{gender}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#004080" }}>Email address</span><span>{email}</span></div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#004080" }}><span>Phone Type</span><span>Phone Number</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Mobile</span><span>{mobile}</span></div>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#004080" }}><span>ID Type</span><span>ID Number</span></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>PAN</span><span>{pan}</span></div>
              </div>
            </div>
          </div>

          <SectionBar
            title="CREDIT ENQUIRIES"
            rightBadge={enquiriesRaw.length === 0 ? <span style={{ color: "#004080", fontWeight: 700, fontSize: "8.5px" }}>No Records Found</span> : undefined}
          />
          <div style={{ fontSize: "8px", color: "#6b7280", fontStyle: "italic", marginBottom: "6px" }}>
            This section shows the names of the credit institutions that have processed a credit / loan application for you.
          </div>

          {enquiriesRaw.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7.5px", border: "1px solid #d1d5db", marginBottom: "10px" }}>
              <thead>
                <tr style={{ background: "#f9fafb", color: "#004080" }}>
                  <th style={{ padding: "3px 4px", border: "1px solid #d1d5db", textAlign: "left" }}>Date of Request</th>
                  <th style={{ padding: "3px 4px", border: "1px solid #d1d5db", textAlign: "left" }}>Institution</th>
                  <th style={{ padding: "3px 4px", border: "1px solid #d1d5db", textAlign: "left" }}>Enquiry Purpose</th>
                  <th style={{ padding: "3px 4px", border: "1px solid #d1d5db", textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {enquiriesRaw.map((enq, i) => {
                  const amt = enq?.CAPS_Applicant_Details?.Amount_Financed || enq?.Amount_Financed || enq?.amount;
                  return (
                    <tr key={i} style={{ background: i % 2 === 0 ? "#ffffff" : "#f9fafb" }}>
                      <td style={{ padding: "2px 4px", border: "1px solid #d1d5db" }}>{fmtDate(enq.Date_of_Request_Non_Normalized || enq.date)}</td>
                      <td style={{ padding: "2px 4px", border: "1px solid #d1d5db", fontWeight: 600 }}>{String(enq.Subscriber_Name || enq.institution || "-")}</td>
                      <td style={{ padding: "2px 4px", border: "1px solid #d1d5db" }}>{String(enq.Enquiry_Reason || enq.purpose || "-")}</td>
                      <td style={{ padding: "2px 4px", border: "1px solid #d1d5db", textAlign: "right" }}>{amt ? fmtAmt(amt) : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <SectionBar title="CONTACTING US" />
          <div style={{ fontSize: "8px", color: "#374151", lineHeight: "1.4", marginBottom: "8px" }}>
            If you find a discrepancy in your report, it is important to quickly raise it with your lender. Under the Credit Information Companies (Regulation) Act 2005 and as per the guidelines set by the Reserve Bank of India, Experian Credit Information Company of India Private Limited is not authorized to change any data in your credit information report without authorisation from your lender. However, we would be happy to help you with this process. If you would like us to help please visit https://consumer.experian.in/ECV-OLN/ to raise a dispute regarding the discrepancy.
          </div>

          <SectionBar title="LEGEND" />
          <div style={{ fontSize: "8px", color: "#004080", fontStyle: "italic", lineHeight: "1.7", marginBottom: "12px", paddingLeft: "4px" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div><strong>Active:</strong> Credit Accounts that do not have &apos;Date Closed&apos; populated.</div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div><strong>Closed :</strong> Credit accounts that have &apos;Date Closed&apos; populated.</div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div><strong>CO:</strong> Entity ceased while account was open.</div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div><strong>CC:</strong> Entity ceased while account was closed.</div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div><strong>DPD :</strong> Days Past Due. Number of days that have passed from the agreed payment due date of EMI.</div>
            </div>
            <div style={{ marginLeft: "18px", marginTop: "2px", marginBottom: "2px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>DPD &apos;0&apos; :</strong> The number &apos;0&apos; in the circle indicates that the Payment is made as agreed and the credit account is up to date.</div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>DPD &gt;0 :</strong> The number in the circle indicates the &quot;Days Past Due&quot; reported by the respective lender.</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px", marginBottom: "2px" }}>
              <span style={{ color: "#004080", fontSize: "10px" }}>•</span>
              <div>When the below alphabets are shown in the DPD table, it means the lender is reporting Asset Classification and indicates the following:</div>
            </div>
            <div style={{ marginLeft: "18px", marginTop: "2px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>S : Standard:</strong> An account which is overdue for less than 90 days is considered as a Standard asset as per RBI guidelines.</div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>M : Special Mention:</strong> These accounts are &quot;Standard&quot; assets but for some discrepancy the lending organization would like to monitor this account closely.</div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>B : Substandard:</strong> An account which is overdue by 90 days for a period of less than or equal to 12 months is classified as Substandard asset as per RBI guidelines</div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>D : Doubtful:</strong> An account which is overdue by 90 days for more than 12 months is classified as doubtful asset as per RBI guidelines.</div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginBottom: "2px" }}>
                <span style={{ color: "#0072bb", fontSize: "9px" }}>o</span>
                <div><strong>L : Loss:</strong> An account where loss has been identified but the amount has not been written off, wholly or partially is classified as Loss asset as per RBI guidelines.</div>
              </div>
            </div>
          </div>

          <div style={{ textAlign: "center", fontSize: "8.5px", color: "#64748b", margin: "10px 0", letterSpacing: "1px", fontFamily: "Segoe UI, Arial, sans-serif" }}>
            &lt;---------- END OF REPORT ----------&gt;
          </div>

          <div style={{ fontSize: "6.5px", color: "#64748b", lineHeight: "1.4", textAlign: "justify", fontFamily: "Segoe UI, Arial, sans-serif" }}>
            Experian Credit Information Company of India Private Limited (&quot;ECICI&quot;) is registered as a Credit Information Company with the Reserve Bank of India. ECICI has empanelled several credit institutions / specified users (&quot;Members&quot;) with it, from whom it collects information / data for the bureau operations. The current Experian Credit Information Report and Experian Credit Score (&quot;Report&quot;) is a reflection of this information / data as submitted by the Member to ECICI. The Report may thus be limited to the information / data contributed by the Member. The information / data provided in the Report is as current and up to date as provided by the Members. The Report is not a guarantee of any particular outcome and you may therefore not use any information, in full or in part, as the sole basis for any decision you take. ECICI does not accept any responsibility for any loss that may arise to you from relying on the information / data in the Report. ECICI will use all reasonable skill and care in the supply of the information / data to you.
          </div>

          <div style={{ flex: 1 }} />
          {renderFooter(totalPages)}
        </div>

      </div>
    );
  }
);

ExperianBureauPdfTemplate.displayName = "ExperianBureauPdfTemplate";
