import React, { useState, useRef, useCallback } from "react";
import {
  Upload,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Trash2,
  Eye,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = "tdp_core_auth_token";
const TENANT_KEY = "tdp_core_tenant_id";

type ImportType = "invoices" | "expenses";
type Step = "select" | "upload" | "preview" | "result";

interface PreviewData {
  filename: string;
  total_rows: number;
  headers: string[];
  rows: Record<string, any>[];
  type: ImportType;
  required_fields: string[];
}

interface ImportResult {
  imported: number;
  skipped: number;
  errors: { row: number; error: string }[];
}

const TYPE_LABELS: Record<ImportType, { label: string; desc: string; icon: React.ReactNode }> = {
  invoices: {
    label: "Facturas / Ingresos",
    desc: "Importar facturas de venta desde CSV o Excel",
    icon: <FileSpreadsheet size={32} className="text-blue-500" />,
  },
  expenses: {
    label: "Gastos / Egresos",
    desc: "Importar gastos y pagos desde CSV o Excel",
    icon: <FileText size={32} className="text-red-500" />,
  },
};

export function DataImport() {
  const [step, setStep] = useState<Step>("select");
  const [importType, setImportType] = useState<ImportType>("invoices");
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const headers = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const tenantId = localStorage.getItem(TENANT_KEY) || "";
    return {
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    };
  };

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const hdrs = await headers();
      const fd = new FormData();
      fd.append("file", file);
      fd.append("type", importType);

      const res = await fetch(`${API_URL}/api/import/preview`, {
        method: "POST",
        headers: hdrs,
        body: fd,
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || "Upload failed");
      setPreview(json);
      setStep("preview");
    } catch (e: any) {
      setError(e.message || "Error uploading file");
    } finally {
      setLoading(false);
    }
  }, [importType]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setLoading(true);
    setError(null);
    try {
      const hdrs = await headers();
      const res = await fetch(`${API_URL}/api/import/confirm`, {
        method: "POST",
        headers: { ...hdrs, "Content-Type": "application/json" },
        body: JSON.stringify({ type: preview.type, rows: preview.rows }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || "Import failed");
      setResult(json);
      setStep("result");
    } catch (e: any) {
      setError(e.message || "Error importing data");
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setStep("select");
    setPreview(null);
    setResult(null);
    setError(null);
  };

  // Step 1: Select type
  if (step === "select") {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <h1 className="text-2xl font-black text-gray-800 mb-2">Importar Datos</h1>
        <p className="text-gray-500 text-sm mb-8">
          Importe facturas o gastos desde archivos CSV o Excel
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {(Object.entries(TYPE_LABELS) as [ImportType, typeof TYPE_LABELS.invoices][]).map(
            ([key, val]) => (
              <button
                key={key}
                onClick={() => { setImportType(key); setStep("upload"); }}
                className={`flex items-start gap-4 p-6 rounded-xl border-2 text-left transition-all hover:shadow-lg ${
                  importType === key
                    ? "border-[#D40000] bg-red-50"
                    : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <div className="flex-shrink-0 mt-1">{val.icon}</div>
                <div>
                  <p className="font-bold text-gray-800">{val.label}</p>
                  <p className="text-sm text-gray-500 mt-1">{val.desc}</p>
                </div>
              </button>
            )
          )}
        </div>

        <div className="bg-gray-50 rounded-xl p-6">
          <h3 className="font-bold text-gray-700 mb-3">Formato esperado del archivo</h3>
          <div className="text-sm text-gray-600 space-y-2">
            <p><strong>Facturas:</strong> Las columnas se auto-detectan. Ejemplos de nombres:</p>
            <ul className="list-disc list-inside ml-4 text-gray-500">
              <li>nro_factura, tipo_documento, cliente, monto, sucursal, fecha</li>
              <li>document_number, document_type, customer_name, total_amount, branch</li>
            </ul>
            <p className="mt-3"><strong>Gastos:</strong> Ejemplos de columnas:</p>
            <ul className="list-disc list-inside ml-4 text-gray-500">
              <li>concepto, monto, proveedor, tipo_pago, sucursal, fecha</li>
              <li>concept, amount, recipient_name, payment_type, branch</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Upload
  if (step === "upload") {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <button onClick={() => setStep("select")} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft size={16} /> Volver
        </button>
        <h1 className="text-2xl font-black text-gray-800 mb-2">
          Importar {TYPE_LABELS[importType].label}
        </h1>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 flex items-center gap-2 text-red-700 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-16 text-center cursor-pointer transition-all ${
            dragOver
              ? "border-[#D40000] bg-red-50"
              : "border-gray-300 hover:border-gray-400 bg-white"
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls,.txt"
            className="hidden"
            onChange={handleFileInput}
          />
          {loading ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="animate-spin text-[#D40000]" size={48} />
              <p className="text-gray-500 font-bold">Procesando archivo...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <Upload size={48} className={dragOver ? "text-[#D40000]" : "text-gray-400"} />
              <div>
                <p className="font-bold text-gray-700">
                  {dragOver ? "Suelte el archivo aqui" : "Arrastre un archivo o haga click"}
                </p>
                <p className="text-sm text-gray-400 mt-1">CSV, Excel (.xlsx, .xls) — Max 10MB</p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Step 3: Preview
  if (step === "preview" && preview) {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <button onClick={() => setStep("upload")} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft size={16} /> Volver a subir archivo
        </button>

        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-black text-gray-800">
              Vista Previa — {TYPE_LABELS[importType].label}
            </h1>
            <p className="text-sm text-gray-500">
              Archivo: <strong>{preview.filename}</strong> | {preview.total_rows} filas detectadas
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={reset} className="px-4 py-2 bg-gray-100 rounded-lg text-gray-600 text-sm font-bold hover:bg-gray-200">
              Cancelar
            </button>
            <button
              onClick={handleConfirm}
              disabled={loading}
              className="px-6 py-2 bg-[#D40000] text-white rounded-lg text-sm font-bold hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
            >
              {loading ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
              {loading ? "Importando..." : `Importar ${preview.rows.length} filas`}
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 flex items-center gap-2 text-red-700 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">#</th>
                  {preview.headers.map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {preview.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-400 text-xs">{idx + 1}</td>
                    {preview.headers.map((h) => (
                      <td key={h} className="px-3 py-2 text-gray-700 whitespace-nowrap max-w-[200px] truncate">
                        {String(row[h] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.total_rows > preview.rows.length && (
            <div className="px-4 py-2 bg-gray-50 text-xs text-gray-500 text-center border-t">
              Mostrando {preview.rows.length} de {preview.total_rows} filas
            </div>
          )}
        </div>
      </div>
    );
  }

  // Step 4: Result
  if (step === "result" && result) {
    const hasErrors = result.errors.length > 0;
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="text-center mb-8">
          {result.imported > 0 && !hasErrors ? (
            <CheckCircle2 size={64} className="mx-auto text-green-500 mb-4" />
          ) : result.imported > 0 ? (
            <AlertTriangle size={64} className="mx-auto text-yellow-500 mb-4" />
          ) : (
            <XCircle size={64} className="mx-auto text-red-500 mb-4" />
          )}
          <h1 className="text-2xl font-black text-gray-800 mb-2">Importacion Completada</h1>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-green-50 rounded-xl p-4 text-center">
            <p className="text-3xl font-black text-green-600">{result.imported}</p>
            <p className="text-sm text-green-700 font-bold">Importados</p>
          </div>
          <div className="bg-yellow-50 rounded-xl p-4 text-center">
            <p className="text-3xl font-black text-yellow-600">{result.skipped}</p>
            <p className="text-sm text-yellow-700 font-bold">Omitidos</p>
          </div>
          <div className="bg-red-50 rounded-xl p-4 text-center">
            <p className="text-3xl font-black text-red-600">{result.errors.length}</p>
            <p className="text-sm text-red-700 font-bold">Errores</p>
          </div>
        </div>

        {hasErrors && (
          <div className="bg-white rounded-xl border overflow-hidden mb-6">
            <div className="px-4 py-3 bg-red-50 border-b">
              <p className="font-bold text-red-700 text-sm">Errores de importacion</p>
            </div>
            <div className="max-h-48 overflow-y-auto">
              {result.errors.map((err, idx) => (
                <div key={idx} className="px-4 py-2 border-b last:border-0 text-sm">
                  <span className="text-gray-500">Fila {err.row}:</span>{" "}
                  <span className="text-red-600">{err.error}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-3 justify-center">
          <button onClick={reset} className="px-6 py-3 bg-gray-100 rounded-xl text-gray-700 font-bold hover:bg-gray-200">
            Importar otro archivo
          </button>
        </div>
      </div>
    );
  }

  return null;
}
