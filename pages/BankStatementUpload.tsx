import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Trash2,
  Eye,
  Building2,
  Calendar,
  DollarSign,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = "tdp_core_auth_token";
const TENANT_KEY = "tdp_core_tenant_id";

type Step = "select" | "upload" | "preview" | "result";

interface BankAccount {
  id: number;
  bank_code: string;
  reference: string;
  balance: number;
  bank_name?: string;
  payment_types?: string[];
  sucursal?: string;
}

interface PreviewData {
  filename: string;
  bank_account: { id: number; bank_name: string; reference: string };
  total_lines: number;
  column_map: Record<string, string>;
  total_credits: number;
  total_debits: number;
  closing_balance: number;
  lines: PreviewLine[];
}

interface PreviewLine {
  line_number: number;
  transaction_date: string;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number | null;
  raw_data: Record<string, any>;
}

interface ImportResult {
  imported: number;
  statement_id: string;
}

export function BankStatementUpload() {
  const [step, setStep] = useState<Step>("select");
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<BankAccount | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Existing statements list
  const [existingStmts, setExistingStmts] = useState<any[]>([]);

  const getHeaders = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const tenantId = localStorage.getItem(TENANT_KEY) || "";
    return {
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    };
  };

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/data/bank_accounts`, { headers: hdrs });
      const data = await res.json();
      if (data.ok) setAccounts(data.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchExistingStatements = async () => {
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements`, { headers: hdrs });
      const data = await res.json();
      if (data.ok) setExistingStmts(data.statements || []);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchAccounts();
    fetchExistingStatements();
  }, []);

  const handleFile = useCallback(async (file: File) => {
    if (!selectedAccount) {
      setError("Selecciona una cuenta bancaria primero");
      return;
    }
    setError(null);
    setLoading(true);
    setStep("upload");
    try {
      const hdrs = await getHeaders();
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bank_account_id", String(selectedAccount.id));

      const res = await fetch(`${API_URL}/api/bank-statements/preview`, {
        method: "POST",
        headers: hdrs,
        body: fd,
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setPreview(data);
      setStep("preview");
    } catch (e: any) {
      setError(e.message || "Error al procesar archivo");
      setStep("select");
    } finally {
      setLoading(false);
    }
  }, [selectedAccount]);

  const handleConfirm = async () => {
    if (!preview) return;
    setLoading(true);
    try {
      const hdrs = await getHeaders();
      const res = await fetch(`${API_URL}/api/bank-statements/confirm`, {
        method: "POST",
        headers: { ...hdrs, "Content-Type": "application/json" },
        body: JSON.stringify({
          bank_account_id: preview.bank_account.id,
          filename: preview.filename,
          lines: preview.lines,
          closing_balance: preview.closing_balance,
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setResult({ imported: data.imported_lines, statement_id: data.statement.id });
      setStep("result");
      fetchExistingStatements();
    } catch (e: any) {
      setError(e.message || "Error al confirmar importación");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteStatement = async (id: string) => {
    if (!confirm("¿Eliminar esta declaración y sus líneas?")) return;
    try {
      const hdrs = await getHeaders();
      await fetch(`${API_URL}/api/bank-statements/${id}`, { method: "DELETE", headers: hdrs });
      fetchExistingStatements();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragOver(false), []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const reset = () => {
    setStep("select");
    setPreview(null);
    setResult(null);
    setError(null);
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center shadow-lg shadow-green-500/20">
          <Building2 size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Extracto Bancario</h1>
          <p className="text-sm text-gray-500">Importar movimientos bancarios desde CSV o Excel</p>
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

      {/* Step: Select Account */}
      {step === "select" && (
        <div className="space-y-6">
          {/* Account Selection */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-lg font-semibold mb-4">1. Seleccionar Cuenta Bancaria</h2>
            {loading && accounts.length === 0 ? (
              <Loader2 size={20} className="animate-spin text-gray-400" />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    onClick={() => setSelectedAccount(acc)}
                    className={`text-left p-4 rounded-lg border-2 transition-all ${
                      selectedAccount?.id === acc.id
                        ? "border-green-500 bg-green-50 shadow-md"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Building2 size={16} className={selectedAccount?.id === acc.id ? "text-green-600" : "text-gray-400"} />
                      <span className="font-semibold text-sm">{acc.bank_name || acc.bank_code}</span>
                    </div>
                    <p className="text-xs text-gray-500">Cta: {acc.reference}</p>
                    <p className="text-xs text-gray-400 mt-1">Saldo: ${(acc.balance || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(acc.payment_types || []).slice(0, 2).map((pt) => (
                        <span key={pt} className="px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-medium text-gray-600">
                          {pt}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* File Upload */}
          {selectedAccount && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold mb-4">2. Subir Archivo (CSV o Excel)</h2>
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all ${
                  dragOver ? "border-green-500 bg-green-50" : "border-gray-300 hover:border-green-400"
                }`}
              >
                <Upload size={40} className={`mx-auto mb-4 ${dragOver ? "text-green-500" : "text-gray-400"}`} />
                <p className="text-sm font-medium text-gray-700 mb-1">
                  Arrastra un archivo aquí o haz click para seleccionar
                </p>
                <p className="text-xs text-gray-400">CSV (.csv) o Excel (.xlsx)</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
              </div>
            </div>
          )}

          {/* Existing Statements */}
          {existingStmts.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-lg font-semibold mb-4">Extractos Anteriores</h2>
              <div className="space-y-2">
                {existingStmts.map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100">
                    <div className="flex items-center gap-3">
                      <FileSpreadsheet size={18} className="text-gray-400" />
                      <div>
                        <p className="text-sm font-medium">{s.filename}</p>
                        <p className="text-xs text-gray-500">
                          {s.bank_name} • {s.account_reference} • {s.line_count} líneas
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.status === "reconciled" ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"}`}>
                        {s.status === "reconciled" ? "Conciliado" : "Pendiente"}
                      </span>
                      <button onClick={() => handleDeleteStatement(s.id)} className="p-1 text-gray-400 hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step: Uploading */}
      {step === "upload" && (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Loader2 size={40} className="animate-spin text-green-500 mx-auto mb-4" />
          <p className="text-sm font-medium text-gray-700">Procesando archivo...</p>
        </div>
      )}

      {/* Step: Preview */}
      {step === "preview" && preview && (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs text-gray-500 mb-1">Cuenta</p>
              <p className="text-sm font-bold">{preview.bank_account.bank_name}</p>
              <p className="text-xs text-gray-400">{preview.bank_account.reference}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs text-gray-500 mb-1">Archivo</p>
              <p className="text-sm font-bold">{preview.filename}</p>
              <p className="text-xs text-gray-400">{preview.total_lines} movimientos</p>
            </div>
            <div className="bg-green-50 rounded-xl border border-green-200 p-4">
              <p className="text-xs text-green-600 mb-1">Abonos (Créditos)</p>
              <p className="text-lg font-bold text-green-700">
                +${preview.total_credits.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="bg-red-50 rounded-xl border border-red-200 p-4">
              <p className="text-xs text-red-600 mb-1">Cargos (Débitos)</p>
              <p className="text-lg font-bold text-red-700">
                -${preview.total_debits.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          {/* Column Mapping */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Columnas Detectadas</h3>
            <div className="flex flex-wrap gap-2">
              {Object.entries(preview.column_map).map(([field, col]) => (
                <span key={field} className="px-2 py-1 rounded bg-gray-100 text-xs font-mono">
                  <span className="text-green-600 font-semibold">{field}</span>: {col}
                </span>
              ))}
            </div>
          </div>

          {/* Lines Table */}
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="p-4 border-b border-gray-200">
              <h3 className="text-sm font-semibold">Vista Previa (máximo 200 líneas)</h3>
            </div>
            <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">#</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Fecha</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Descripción</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Referencia</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Débito</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Crédito</th>
                    <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {preview.lines.map((line, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-gray-500 text-xs">{line.line_number}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{line.transaction_date}</td>
                      <td className="px-3 py-2 text-gray-700 max-w-xs truncate">{line.description}</td>
                      <td className="px-3 py-2 text-xs text-gray-500 font-mono">{line.reference}</td>
                      <td className="px-3 py-2 text-right text-red-600 font-medium">
                        {line.debit > 0 ? `$${line.debit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-right text-green-600 font-medium">
                        {line.credit > 0 ? `$${line.credit.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-600">
                        {line.balance != null ? `$${line.balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between">
            <button onClick={reset} className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 hover:text-gray-800">
              <ArrowLeft size={16} /> Cancelar
            </button>
            <button
              onClick={handleConfirm}
              disabled={loading}
              className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-green-600 text-white font-medium text-sm hover:bg-green-700 disabled:opacity-50"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              Confirmar Importación
            </button>
          </div>
        </div>
      )}

      {/* Step: Result */}
      {step === "result" && result && (
        <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Importación Exitosa</h2>
          <p className="text-sm text-gray-600 mb-6">
            Se importaron <span className="font-bold text-green-700">{result.imported}</span> movimientos bancarios.
          </p>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
            >
              <ArrowLeft size={16} /> Importar otro
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
