import React, { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Link2,
  Unlink,
  Search,
  Landmark,
  FileSpreadsheet,
  RefreshCw,
  DollarSign,
  Calendar,
  Building2,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = "tdp_core_auth_token";
const TENANT_KEY = "tdp_core_tenant_id";

type ViewMode = "select" | "reconcile";

interface Statement {
  id: string;
  filename: string;
  bank_name: string;
  account_reference: string;
  line_count: number;
  total_credits: number;
  total_debits: number;
  status: string;
  created_at: string;
}

interface Stats {
  total: number;
  reconciled: number;
  unreconciled_credits: number;
  unreconciled_debits: number;
  unreconciled_credit_total: number;
  unreconciled_debit_total: number;
}

interface BankLine {
  id: string;
  line_number: number;
  transaction_date: string;
  description: string;
  reference: string | null;
  debit: number;
  credit: number;
  balance: number | null;
  reconciled: boolean;
  reconciled_table: string | null;
  reconciled_id: number | null;
  reconciled_at: string | null;
}

interface IncomeCandidate {
  id: number;
  amount: number;
  tx_date: string;
  payment_type: string;
  doc_number: string;
  client_name: string;
}

interface ExpenseCandidate {
  id: number;
  amount: number;
  tx_date: string;
  payment_type: string;
  concept: string;
  recipient_name: string;
}

export function Conciliation() {
  const [view, setView] = useState<ViewMode>("select");
  const [statements, setStatements] = useState<Statement[]>([]);
  const [selectedStmt, setSelectedStmt] = useState<Statement | null>(null);
  const [lines, setLines] = useState<BankLine[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoMatching, setAutoMatching] = useState(false);
  const [filter, setFilter] = useState<"all" | "unreconciled" | "reconciled">("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Candidates for manual matching
  const [candidates, setCandidates] = useState<{ incomes: IncomeCandidate[]; expenses: ExpenseCandidate[] } | null>(null);
  const [showManualMatch, setShowManualMatch] = useState<string | null>(null); // bank line id
  const [candidateFilter, setCandidateFilter] = useState<"incomes" | "expenses">("incomes");
  const [candidateSearch, setCandidateSearch] = useState("");

  const getHeaders = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const tenantId = localStorage.getItem(TENANT_KEY) || "";
    return {
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    };
  };

  const fetchStatements = async () => {
    setLoading(true);
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements`, { headers: hdrs });
      const data = await res.json();
      if (data.ok) setStatements(data.statements || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchStatementData = async (stmt: Statement) => {
    setLoading(true);
    try {
      const hdrs = await getHeaders();
      const [linesRes, statsRes] = await Promise.all([
        fetch(`${API_URL}/api/bank-statements/${stmt.id}/lines`, { headers: hdrs }),
        fetch(`${API_URL}/api/bank-statements/${stmt.id}/stats`, { headers: hdrs }),
      ]);
      const linesData = await linesRes.json();
      const statsData = await statsRes.json();
      if (linesData.ok) setLines(linesData.lines || []);
      if (statsData.ok) setStats(statsData.stats);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchCandidates = async (stmtId: string) => {
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements/${stmtId}/candidates`, { headers: hdrs });
      const data = await res.json();
      if (data.ok) setCandidates({ incomes: data.incomes || [], expenses: data.expenses || [] });
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchStatements();
  }, []);

  const handleSelectStatement = async (stmt: Statement) => {
    setSelectedStmt(stmt);
    setView("reconcile");
    setShowManualMatch(null);
    setCandidates(null);
    setFilter("all");
    setSearchTerm("");
    await fetchStatementData(stmt);
  };

  const handleAutoMatch = async () => {
    if (!selectedStmt) return;
    setAutoMatching(true);
    setError(null);
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements/${selectedStmt.id}/auto-match`, {
        method: "POST",
        headers: hdrs,
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      await fetchStatementData(selectedStmt);
      setError(null);
      alert(`Auto-match completado: ${data.matched} conciliados, ${data.unmatched} sin conciliar`);
    } catch (e: any) {
      setError(e.message || "Error en auto-match");
    } finally {
      setAutoMatching(false);
    }
  };

  const handleManualMatch = async (lineId: string, tableName: string, recordId: number) => {
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements/manual-match`, {
        method: "POST",
        headers: { ...hdrs, "Content-Type": "application/json" },
        body: JSON.stringify({ line_id: lineId, table_name: tableName, record_id: recordId }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setShowManualMatch(null);
      setCandidates(null);
      if (selectedStmt) await fetchStatementData(selectedStmt);
    } catch (e: any) {
      setError(e.message || "Error en match manual");
    }
  };

  const handleUnmatch = async (lineIds: string[]) => {
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements/unmatch`, {
        method: "POST",
        headers: { ...hdrs, "Content-Type": "application/json" },
        body: JSON.stringify({ line_ids: lineIds }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      if (selectedStmt) await fetchStatementData(selectedStmt);
    } catch (e: any) {
      setError(e.message || "Error al desconciliar");
    }
  };

  const openManualMatch = async (lineId: string) => {
    setShowManualMatch(lineId);
    setCandidateFilter(lines.find((l) => l.id === lineId)?.credit ? "incomes" : "expenses");
    setCandidateSearch("");
    if (selectedStmt && !candidates) {
      await fetchCandidates(selectedStmt.id);
    }
  };

  const fmt = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2 });

  const filteredLines = lines.filter((l) => {
    if (filter === "reconciled" && !l.reconciled) return false;
    if (filter === "unreconciled" && l.reconciled) return false;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      return (
        l.description.toLowerCase().includes(term) ||
        (l.reference || "").toLowerCase().includes(term) ||
        l.transaction_date.includes(term)
      );
    }
    return true;
  });

  const filteredCandidates =
    candidates && showManualMatch
      ? candidateFilter === "incomes"
        ? candidates.incomes.filter((c) => {
            if (candidateSearch) {
              const term = candidateSearch.toLowerCase();
              return (
                c.doc_number?.toLowerCase().includes(term) ||
                c.client_name?.toLowerCase().includes(term) ||
                c.payment_type?.toLowerCase().includes(term)
              );
            }
            return true;
          })
        : candidates.expenses.filter((c) => {
            if (candidateSearch) {
              const term = candidateSearch.toLowerCase();
              return (
                c.concept?.toLowerCase().includes(term) ||
                c.recipient_name?.toLowerCase().includes(term) ||
                c.payment_type?.toLowerCase().includes(term)
              );
            }
            return true;
          })
      : [];

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
          <Link2 size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Conciliación Bancaria</h1>
          <p className="text-sm text-gray-500">Conciliar movimientos bancarios con registros internos</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-2">
          <AlertTriangle size={18} className="text-red-500" />
          <span className="text-sm text-red-700">{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600">
            <XCircle size={16} />
          </button>
        </div>
      )}

      {/* SELECT VIEW */}
      {view === "select" && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Seleccionar Extracto para Conciliar</h2>
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 size={24} className="animate-spin text-gray-400" />
            </div>
          ) : statements.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <FileSpreadsheet size={40} className="text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No hay extractos bancarios importados</p>
              <p className="text-xs text-gray-400 mt-1">Importa un extracto primero en "Extracto Bancario"</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {statements.map((s) => (
                <button
                  key={s.id}
                  onClick={() => handleSelectStatement(s)}
                  className="text-left p-5 rounded-xl border-2 border-gray-200 hover:border-blue-400 bg-white transition-all hover:shadow-md"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <Building2 size={16} className="text-gray-400" />
                    <span className="font-semibold text-sm">{s.bank_name}</span>
                  </div>
                  <p className="text-xs text-gray-500 mb-3">{s.account_reference} • {s.filename}</p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-green-50 rounded-lg p-2">
                      <p className="text-green-600 font-medium">Créditos</p>
                      <p className="text-green-700 font-bold">{fmt(s.total_credits)}</p>
                    </div>
                    <div className="bg-red-50 rounded-lg p-2">
                      <p className="text-red-600 font-medium">Débitos</p>
                      <p className="text-red-700 font-bold">{fmt(s.total_debits)}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-xs text-gray-400">{s.line_count} movimientos</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.status === "reconciled" ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"}`}>
                      {s.status === "reconciled" ? "Conciliado" : "Pendiente"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* RECONCILE VIEW */}
      {view === "reconcile" && selectedStmt && (
        <div className="space-y-6">
          {/* Back button */}
          <button onClick={() => setView("select")} className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700">
            <ArrowLeft size={16} /> Volver a extractos
          </button>

          {/* Statement Info + Stats */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="md:col-span-2 bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Building2 size={16} className="text-gray-400" />
                <span className="font-semibold">{selectedStmt.bank_name}</span>
              </div>
              <p className="text-xs text-gray-500">{selectedStmt.account_reference} • {selectedStmt.filename}</p>
            </div>
            {stats && (
              <>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500 mb-1">Total Líneas</p>
                  <p className="text-xl font-bold">{stats.total}</p>
                </div>
                <div className="bg-green-50 rounded-xl border border-green-200 p-4">
                  <p className="text-xs text-green-600 mb-1">Conciliadas</p>
                  <p className="text-xl font-bold text-green-700">{stats.reconciled}</p>
                  <p className="text-[10px] text-green-500 mt-0.5">
                    {stats.total > 0 ? Math.round((stats.reconciled / stats.total) * 100) : 0}% completado
                  </p>
                </div>
                <div className="bg-yellow-50 rounded-xl border border-yellow-200 p-4">
                  <p className="text-xs text-yellow-600 mb-1">Sin Conciliar</p>
                  <p className="text-xl font-bold text-yellow-700">
                    {stats.unreconciled_credits + stats.unreconciled_debits}
                  </p>
                  <p className="text-[10px] text-yellow-500 mt-0.5">
                    {fmt(stats.unreconciled_credit_total)} / {fmt(stats.unreconciled_debit_total)}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Progress bar */}
          {stats && stats.total > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
                <span>Progreso de conciliación</span>
                <span>{Math.round((stats.reconciled / stats.total) * 100)}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-green-500 h-2 rounded-full transition-all"
                  style={{ width: `${(stats.reconciled / stats.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Actions Bar */}
          <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-center gap-3">
              <button
                onClick={handleAutoMatch}
                disabled={autoMatching}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {autoMatching ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                Auto-Conciliar
              </button>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as any)}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
              >
                <option value="all">Todas las líneas</option>
                <option value="unreconciled">Sin conciliar</option>
                <option value="reconciled">Conciliadas</option>
              </select>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm w-56"
              />
            </div>
          </div>

          {/* Lines Table */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">#</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Fecha</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Descripción</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Referencia</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Débito</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Crédito</th>
                    <th className="px-3 py-2 text-center text-xs font-semibold text-gray-600">Estado</th>
                    <th className="px-3 py-2 text-center text-xs font-semibold text-gray-600">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredLines.map((line) => (
                    <tr
                      key={line.id}
                      className={`hover:bg-gray-50 ${line.reconciled ? "bg-green-50/30" : ""}`}
                    >
                      <td className="px-3 py-2 text-gray-500 text-xs">{line.line_number}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs">{line.transaction_date}</td>
                      <td className="px-3 py-2 text-gray-700 max-w-xs truncate text-xs">{line.description}</td>
                      <td className="px-3 py-2 text-xs text-gray-500 font-mono">{line.reference || "—"}</td>
                      <td className="px-3 py-2 text-right text-red-600 font-medium text-xs">
                        {line.debit > 0 ? fmt(line.debit) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right text-green-600 font-medium text-xs">
                        {line.credit > 0 ? fmt(line.credit) : "—"}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {line.reconciled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-medium">
                            <CheckCircle2 size={10} />
                            {line.reconciled_table === "income_payments" ? "Ingreso" : "Gasto"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 text-[10px] font-medium">
                            <AlertTriangle size={10} />
                            Pendiente
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {line.reconciled ? (
                          <button
                            onClick={() => handleUnmatch([line.id])}
                            className="text-red-400 hover:text-red-600 p-1"
                            title="Desconciliar"
                          >
                            <Unlink size={14} />
                          </button>
                        ) : (
                          <button
                            onClick={() => openManualMatch(line.id)}
                            className="text-blue-400 hover:text-blue-600 p-1"
                            title="Conciliar manualmente"
                          >
                            <Link2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredLines.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-gray-400 text-sm">
                        No hay líneas que mostrar
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Manual Match Modal */}
          {showManualMatch && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
                <div className="p-4 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="font-semibold">Conciliar línea manualmente</h3>
                  <button onClick={() => { setShowManualMatch(null); setCandidates(null); }} className="text-gray-400 hover:text-gray-600">
                    <XCircle size={20} />
                  </button>
                </div>
                <div className="p-4 border-b border-gray-100">
                  {/* Show the bank line details */}
                  {(() => {
                    const line = lines.find((l) => l.id === showManualMatch);
                    if (!line) return null;
                    return (
                      <div className="bg-gray-50 rounded-lg p-3 flex items-center gap-4 text-sm">
                        <span className="text-gray-500">{line.transaction_date}</span>
                        <span className="text-gray-700 flex-1 truncate">{line.description}</span>
                        {line.credit > 0 && <span className="text-green-600 font-bold">{fmt(line.credit)}</span>}
                        {line.debit > 0 && <span className="text-red-600 font-bold">{fmt(line.debit)}</span>}
                      </div>
                    );
                  })()}
                  <div className="flex gap-2 mt-3">
                    <button
                      onClick={() => setCandidateFilter("incomes")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${candidateFilter === "incomes" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}
                    >
                      Ingresos
                    </button>
                    <button
                      onClick={() => setCandidateFilter("expenses")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${candidateFilter === "expenses" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-500"}`}
                    >
                      Gastos
                    </button>
                  </div>
                  <div className="relative mt-2">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Buscar por documento, nombre, concepto..."
                      value={candidateSearch}
                      onChange={(e) => setCandidateSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm"
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                  {!candidates ? (
                    <div className="flex justify-center py-8">
                      <Loader2 size={20} className="animate-spin text-gray-400" />
                    </div>
                  ) : filteredCandidates.length === 0 ? (
                    <p className="text-center text-gray-400 text-sm py-8">No hay candidatos disponibles</p>
                  ) : (
                    filteredCandidates.map((c: any) => {
                      const line = lines.find((l) => l.id === showManualMatch);
                      const lineAmount = line?.credit || line?.debit || 0;
                      const amountMatch = Math.abs(c.amount - lineAmount) < 0.01;
                      return (
                        <button
                          key={c.id}
                          onClick={() => handleManualMatch(showManualMatch, candidateFilter === "incomes" ? "income_payments" : "expenses", c.id)}
                          className={`w-full text-left p-3 rounded-lg border transition-all hover:border-blue-400 ${
                            amountMatch ? "border-green-300 bg-green-50" : "border-gray-200"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium">
                                {candidateFilter === "incomes" ? c.doc_number || `Ingreso #${c.id}` : c.concept || `Gasto #${c.id}`}
                              </p>
                              <p className="text-xs text-gray-500">
                                {candidateFilter === "incomes" ? c.client_name : c.recipient_name} • {c.payment_type}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-sm font-bold">{fmt(c.amount)}</p>
                              <p className="text-xs text-gray-400">{c.tx_date}</p>
                              {amountMatch && (
                                <span className="text-[10px] text-green-600 font-medium">✓ Monto coincide</span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
