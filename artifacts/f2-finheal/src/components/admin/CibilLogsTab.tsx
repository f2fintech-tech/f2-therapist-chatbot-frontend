import React, { useEffect, useState, useRef } from "react";
import { getCibilApiLogs, type CibilApiLogItem, type CibilApiLogsResponse } from "../../services/cibil";
import { formatFetchedDateTime, formatFetchedByDisplay } from "../../utils/cibilUtils";

interface CibilLogsTabProps {
  userId?: string;
}

export default function CibilLogsTab({ userId }: CibilLogsTabProps) {
  const [summary, setSummary] = useState<CibilApiLogsResponse["summary"]>({
    total_real_api: 0,
    cibil_real_api: 0,
    experian_real_api: 0,
    today_real_api: 0,
    month_real_api: 0,
    total_cache_hits: 0,
  });
  const [logs, setLogs] = useState<CibilApiLogItem[]>([]);
  const [employeeBreakdown, setEmployeeBreakdown] = useState<{ fetched_by: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [bureau, setBureau] = useState("all");
  const [source, setSource] = useState("real_api");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadLogs = async () => {
    const seq = ++reqSeqRef.current;
    try {
      setLoading(true);
      const data = await getCibilApiLogs({
        page,
        limit: pageSize,
        search: debouncedSearch,
        bureau,
        source,
        status: statusFilter,
        start_date: startDate,
        end_date: endDate,
        requesterId: userId,
      });
      if (seq !== reqSeqRef.current) return;
      setSummary(data.summary);
      setEmployeeBreakdown(data.employee_breakdown || []);
      setLogs(data.logs || []);
      setTotal(data.total || 0);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      console.error("Failed to fetch CIBIL API logs:", err);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [page, debouncedSearch, bureau, source, statusFilter, startDate, endDate, userId]);

  const totalPages = Math.ceil(total / pageSize) || 1;
  const hasFilters = Boolean(search || bureau !== "all" || source !== "real_api" || statusFilter !== "all" || startDate || endDate);

  return (
    <div className="space-y-[16px] animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap border-b border-gray-100 pb-3">
        <div>
          <h3 className="text-[14px] font-bold text-gray-900">
            CIBIL Real API Fetch Logs ({total})
          </h3>
          <p className="text-[10.5px] text-gray-400 mt-[2px]">
            Tracks every real external bureau API call (CIBIL &amp; Experian) vs 30-day saved cache hits.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="h-[32px] px-[12px] rounded-[10px] border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-700 cursor-pointer transition"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-[14px] border border-indigo-200 bg-indigo-50/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-indigo-700">Total Real API Fetches</div>
          <div className="text-[22px] font-black text-indigo-950 mt-1">{summary.total_real_api.toLocaleString("en-IN")}</div>
        </div>
        <div className="rounded-[14px] border border-blue-200 bg-blue-50/60 p-3.5">
          <div className="text-[10px] font-bold uppercase text-blue-700">CIBIL Real API</div>
          <div className="text-[22px] font-black text-blue-950 mt-1">{summary.cibil_real_api.toLocaleString("en-IN")}</div>
        </div>
        <div className="rounded-[14px] border border-purple-200 bg-purple-50/60 p-3.5">
          <div className="text-[10px] font-bold uppercase text-purple-700">Experian Real API</div>
          <div className="text-[22px] font-black text-purple-950 mt-1">{summary.experian_real_api.toLocaleString("en-IN")}</div>
        </div>
        <div className="rounded-[14px] border border-emerald-200 bg-emerald-50/60 p-3.5">
          <div className="text-[10px] font-bold uppercase text-emerald-700">This Month (Real API)</div>
          <div className="text-[22px] font-black text-emerald-950 mt-1">{summary.month_real_api.toLocaleString("en-IN")}</div>
        </div>
        <div className="rounded-[14px] border border-amber-200 bg-amber-50/60 p-3.5">
          <div className="text-[10px] font-bold uppercase text-amber-700">Today (Real API)</div>
          <div className="text-[22px] font-black text-amber-950 mt-1">{summary.today_real_api.toLocaleString("en-IN")}</div>
        </div>
        <div className="rounded-[14px] border border-gray-200 bg-gray-50 p-3.5">
          <div className="text-[10px] font-bold uppercase text-gray-600">30-Day Cache Saved</div>
          <div className="text-[22px] font-black text-gray-900 mt-1">{summary.total_cache_hits.toLocaleString("en-IN")}</div>
        </div>
      </div>

      {/* Employee Breakdown */}
      {employeeBreakdown.length > 0 && (
        <div className="rounded-[14px] border border-gray-200 bg-white p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-600">
              Real API Fetches By User (Click to filter)
            </span>
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(""); setPage(1); }}
                className="text-[10.5px] font-bold text-primary hover:underline cursor-pointer"
              >
                Show All Users
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {employeeBreakdown.map((item) => {
              const displayName = formatFetchedByDisplay(item.fetched_by);
              const isSelected = search.toLowerCase() === item.fetched_by.toLowerCase() || search.toLowerCase() === displayName.toLowerCase();
              return (
                <button
                  key={item.fetched_by}
                  type="button"
                  onClick={() => {
                    setSearch(isSelected ? "" : item.fetched_by);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border text-[11px] font-semibold cursor-pointer transition ${
                    isSelected
                      ? "bg-primary text-white border-primary"
                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-indigo-50 hover:border-indigo-200"
                  }`}
                >
                  <span>{displayName}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    isSelected ? "bg-white/20 text-white" : "bg-indigo-100 text-indigo-800"
                  }`}>
                    {item.count.toLocaleString("en-IN")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PAN, Name, Phone, Employee..."
            className="h-[32px] px-[12px] w-[210px] rounded-[10px] border border-gray-200 text-[11px] font-medium text-gray-700 bg-white focus:outline-none focus:border-primary"
          />
          <select
            value={source}
            onChange={(e) => { setSource(e.target.value); setPage(1); }}
            className="h-[32px] px-[8px] rounded-[10px] border border-gray-200 text-[11px] font-semibold text-gray-700 bg-white cursor-pointer"
          >
            <option value="real_api">Real API Fetches Only</option>
            <option value="all">All Requests (Real + Cached)</option>
            <option value="cached_30_day">30-Day Cache Hits Only</option>
          </select>
          <select
            value={bureau}
            onChange={(e) => { setBureau(e.target.value); setPage(1); }}
            className="h-[32px] px-[8px] rounded-[10px] border border-gray-200 text-[11px] font-semibold text-gray-700 bg-white cursor-pointer"
          >
            <option value="all">All Bureaus</option>
            <option value="cibil">CIBIL</option>
            <option value="experian">Experian</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="h-[32px] px-[8px] rounded-[10px] border border-gray-200 text-[11px] font-semibold text-gray-700 bg-white cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="success">Success</option>
            <option value="no_record">No Record</option>
            <option value="error">Error</option>
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            className="h-[32px] px-[8px] rounded-[10px] border border-gray-200 text-[11px] font-medium text-gray-700 bg-white cursor-pointer"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            className="h-[32px] px-[8px] rounded-[10px] border border-gray-200 text-[11px] font-medium text-gray-700 bg-white cursor-pointer"
          />
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setBureau("all");
                setSource("real_api");
                setStatusFilter("all");
                setStartDate("");
                setEndDate("");
                setPage(1);
              }}
              className="h-[32px] px-[10px] rounded-[10px] border border-gray-200 bg-gray-50 hover:bg-gray-100 text-[11px] font-bold text-gray-600 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center gap-1.5">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-[32px] w-[32px] rounded-[10px] border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 text-[11px] font-bold cursor-pointer"
          >
            ←
          </button>
          <span className="text-[11px] font-semibold text-gray-500 px-1">
            {page} / {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-[32px] w-[32px] rounded-[10px] border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 text-[11px] font-bold cursor-pointer"
          >
            →
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-gray-200 rounded-[16px] overflow-x-auto bg-white shadow-xs">
        <table className="w-full min-w-[820px] text-left text-[12px] border-collapse">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold">
              <th className="p-[12px]">Date &amp; Time (IST)</th>
              <th className="p-[12px]">Customer / Phone</th>
              <th className="p-[12px]">PAN</th>
              <th className="p-[12px]">Bureau</th>
              <th className="p-[12px]">Fetch Type</th>
              <th className="p-[12px]">Status</th>
              <th className="p-[12px]">Score</th>
              <th className="p-[12px]">Fetched By</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx} className="border-b border-gray-100 animate-pulse">
                  <td className="p-[12px]" colSpan={8}>
                    <div className="h-4 bg-gray-100 rounded w-full"></div>
                  </td>
                </tr>
              ))
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center p-6 text-gray-400">
                  No CIBIL API log records found for the selected filters.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const isReal = log.source === "real_api";
                const statusBadge =
                  log.status === "success"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : log.status === "no_record"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-rose-50 text-rose-700 border-rose-200";
                return (
                  <tr key={log.id} className="border-b border-gray-100 hover:bg-gray-50/50">
                    <td className="p-[12px] text-gray-600 whitespace-nowrap">
                      {formatFetchedDateTime(log.created_at) || "-"}
                    </td>
                    <td className="p-[12px]">
                      <div className="font-bold text-gray-900">{log.customer_name || "Guest"}</div>
                      <div className="text-[10.5px] text-gray-400">{log.phone || "-"}</div>
                    </td>
                    <td className="p-[12px] font-mono font-semibold text-gray-700 uppercase">
                      {log.pan || "-"}
                    </td>
                    <td className="p-[12px]">
                      <span className={`inline-flex px-[8px] py-[2px] rounded-full text-[9.5px] font-bold uppercase ${
                        log.bureau?.toLowerCase().includes("experian")
                          ? "bg-purple-100 text-purple-700 border border-purple-200"
                          : "bg-blue-100 text-blue-700 border border-blue-200"
                      }`}>
                        {log.bureau}
                      </span>
                    </td>
                    <td className="p-[12px]">
                      <span className={`inline-flex px-[8px] py-[2px] rounded-full text-[9.5px] font-bold border ${
                        isReal
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                          : "bg-gray-100 text-gray-600 border-gray-200"
                      }`}>
                        {isReal ? "Real API" : "30-Day Cache"}
                      </span>
                    </td>
                    <td className="p-[12px]">
                      <span className={`inline-flex px-[8px] py-[2px] rounded-full text-[9.5px] font-bold uppercase border ${statusBadge}`}>
                        {log.status}
                      </span>
                    </td>
                    <td className="p-[12px] font-bold text-gray-800">
                      {log.score !== null && log.score !== undefined ? log.score : "-"}
                    </td>
                    <td className="p-[12px] text-gray-700 font-medium">
                      <div className="font-bold text-gray-900">{formatFetchedByDisplay(log.fetched_by)}</div>
                      {(log.employee_id || (log.fetched_by && log.fetched_by.includes("("))) && (
                        <div className="text-[10px] font-mono text-gray-400">
                          {log.employee_id || log.fetched_by?.match(/\(([^)]+)\)/)?.[1]}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
