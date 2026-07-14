import React, { useState, useEffect, useCallback } from "react";
import {
  FileText,
  Download,
  Calculator,
  Building2,
  Loader2,
  AlertTriangle,
  Calendar,
  Filter,
  ChevronDown,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const TOKEN_KEY = "tdp_core_auth_token";
const TENANT_KEY = "tdp_core_tenant_id";

type LibroType = "ventas" | "compras";

interface Summary {
  total_documents: number;
  total_ventas?: number;
  total_compras?: number;
  base_imponible: number;
  iva_debito?: number;
  iva_soadportado?: number;
}

const MONTHS_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function SeniatDeclaration() {
  const now = new Date();
  const [libroType, setLibroType] = useState<LibroType>("ventas");
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [branch, setBranch] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const getHeaders = async () => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const tenantId = localStorage.getItem(TENANT_KEY) || "";
    return {
      Authorization: `Bearer ${token}`,
      ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    };
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const hdrs = await getHeaders();
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
      });
      if (branch) params.set("branch", branch);

      const endpoint = libroType === "ventas" ? "libro-ventas" : "libro-compras";
      const res = await fetch(`${API_URL}/api/fiscal/${endpoint}?${params}`, {
        headers: hdrs,
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || "Error loading data");
      setData(json);
    } catch (e: any) {
      setError(e.message || "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  }, [month, year, branch, libroType]);

  const downloadFile = async (format: "xml" | "txt") => {
    try {
      const hdrs = await getHeaders();
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
      });
      if (branch) params.set("branch", branch);

      const endpoint = libroType === "ventas" ? "libro-ventas" : "libro-compras";
      const ext = format === "xml" ? "xml" : "txt";
      const res = await fetch(`${API_URL}/api/fiscal/${endpoint}/${ext}?${params}`, {
        headers: hdrs,
      });
      if (!res.ok) throw new Error("Download failed");

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `libro_${libroType}_${year}_${String(month).padStart(2, "0")}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert("Error descargando: " + e.message);
    }
  };

  const summary: Summary | null = data?.summary || null;
  const docs: any[] = data?.documents || [];
  const tenant = data?.tenant || null;

  return (
    <div className="max-w-7xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-black text-gray-800 flex items-center gap-2">
            <FileText size={28} className="text-[#D40000]" />
            Declaracion SENIAT
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Libro de Ventas y Compras — Formato XML y Formato 1 (TXT)
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border p-4 mb-6">
        <div className="flex flex-wrap gap-4 items-end">
          {/* Libro type */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Tipo de Libro</label>
            <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
              <button
                onClick={() => { setLibroType("ventas"); setData(null); }}
                className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${
                  libroType === "ventas"
                    ? "bg-[#D40000] text-white shadow"
                    : "text-gray-600 hover:bg-gray-200"
                }`}
              >
                Libro de Ventas
              </button>
              <button
                onClick={() => { setLibroType("compras"); setData(null); }}
                className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${
                  libroType === "compras"
                    ? "bg-[#D40000] text-white shadow"
                    : "text-gray-600 hover:bg-gray-200"
                }`}
              >
                Libro de Compras
              </button>
            </div>
          </div>

          {/* Month */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Mes</label>
            <select
              value={month}
              onChange={(e) => setMonth(parseInt(e.target.value))}
              className="border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#D40000] outline-none"
            >
              {MONTHS_ES.map((m, i) => (
                <option key={i} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>

          {/* Year */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Ano</label>
            <select
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value))}
              className="border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#D40000] outline-none"
            >
              {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Branch */}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Sucursal</label>
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#D40000] outline-none"
            >
              <option value="">Todas</option>
              <option value="Boleita">Boleita</option>
              <option value="Sabana Grande">Sabana Grande</option>
            </select>
          </div>

          {/* Load button */}
          <button
            onClick={fetchData}
            disabled={loading}
            className="px-6 py-2 bg-[#D40000] text-white rounded-lg text-sm font-bold hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
          >
            {loading ? <Loader2 className="animate-spin" size={16} /> : <Calculator size={16} />}
            {loading ? "Calculando..." : "Calcular"}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 flex items-center gap-2 text-red-700 text-sm">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {/* Summary Cards */}
      {summary && (
        <>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              {tenant && (
                <div className="bg-gray-100 rounded-lg px-3 py-1.5 text-sm">
                  <span className="font-bold">{tenant.name}</span>
                  <span className="text-gray-500 ml-2">RIF: {tenant.rif}</span>
                </div>
              )}
              <div className="bg-blue-50 rounded-lg px-3 py-1.5 text-sm text-blue-700 font-bold">
                {MONTHS_ES[month - 1]} {year}
              </div>
              {branch && (
                <div className="bg-purple-50 rounded-lg px-3 py-1.5 text-sm text-purple-700 font-bold">
                  {branch}
                </div>
              )}
            </div>

            {/* Download buttons */}
            <div className="flex gap-2">
              <button
                onClick={() => downloadFile("xml")}
                className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold hover:bg-green-700 flex items-center gap-2"
              >
                <Download size={16} /> XML SENIAT
              </button>
              <button
                onClick={() => downloadFile("txt")}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700 flex items-center gap-2"
              >
                <Download size={16} /> Formato 1 (.txt)
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white rounded-xl border p-4">
              <p className="text-xs font-bold text-gray-400 uppercase">Documentos</p>
              <p className="text-2xl font-black text-gray-800">{summary.total_documents}</p>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <p className="text-xs font-bold text-gray-400 uppercase">
                {libroType === "ventas" ? "Total Ventas" : "Total Compras"}
              </p>
              <p className="text-2xl font-black text-gray-800">
                ${(summary.total_ventas || summary.total_compras || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="bg-blue-50 rounded-xl border border-blue-100 p-4">
              <p className="text-xs font-bold text-blue-400 uppercase">Base Imponible</p>
              <p className="text-2xl font-black text-blue-700">
                ${summary.base_imponible.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="bg-green-50 rounded-xl border border-green-100 p-4">
              <p className="text-xs font-bold text-green-400 uppercase">
                {libroType === "ventas" ? "IVA Debito Fiscal" : "IVA Soportado"}
              </p>
              <p className="text-2xl font-black text-green-700">
                ${(summary.iva_debito || summary.iva_soadportado || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          {/* Data Table */}
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-gray-50 flex items-center justify-between">
              <h3 className="font-bold text-gray-700 text-sm">
                {libroType === "ventas" ? "Libro de Ventas" : "Libro de Compras"} — Detalle
              </h3>
              <span className="text-xs text-gray-500">{docs.length} registros</span>
            </div>
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">#</th>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">Fecha</th>
                    <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">Nro. Documento</th>
                    {libroType === "ventas" && (
                      <>
                        <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">Cliente</th>
                        <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">RIF/Cedula</th>
                      </>
                    )}
                    {libroType === "compras" && (
                      <th className="px-3 py-2 text-left text-xs font-bold text-gray-500 uppercase">Proveedor</th>
                    )}
                    <th className="px-3 py-2 text-right text-xs font-bold text-gray-500 uppercase">Base Imp.</th>
                    <th className="px-3 py-2 text-right text-xs font-bold text-gray-500 uppercase">IVA (16%)</th>
                    <th className="px-3 py-2 text-right text-xs font-bold text-gray-500 uppercase">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {docs.map((d: any, idx: number) => {
                    const total = d.total_amount || d.amount_usd || 0;
                    const base = total / 1.16;
                    const iva = total - base;
                    return (
                      <tr key={idx} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-400 text-xs">{idx + 1}</td>
                        <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                          {new Date(d.date).toLocaleDateString("es-VE")}
                        </td>
                        <td className="px-3 py-2 text-gray-700 font-mono text-xs">
                          {d.document_number || d.purchase_doc || "—"}
                        </td>
                        {libroType === "ventas" && (
                          <>
                            <td className="px-3 py-2 text-gray-700">{d.customer_name || "—"}</td>
                            <td className="px-3 py-2 text-gray-500 font-mono text-xs">{d.customer_id || "—"}</td>
                          </>
                        )}
                        {libroType === "compras" && (
                          <td className="px-3 py-2 text-gray-700">{d.provider_name || "—"}</td>
                        )}
                        <td className="px-3 py-2 text-right text-gray-700 font-mono">
                          ${base.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-right text-green-700 font-mono font-bold">
                          ${iva.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-800 font-mono font-bold">
                          ${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {docs.length === 0 && (
              <div className="p-8 text-center text-gray-400">
                No hay documentos para este periodo
              </div>
            )}
          </div>
        </>
      )}

      {/* Empty state */}
      {!data && !loading && !error && (
        <div className="text-center py-16 text-gray-400">
          <FileText size={48} className="mx-auto mb-4 text-gray-300" />
          <p className="font-bold">Seleccione periodo y haga click en Calcular</p>
          <p className="text-sm mt-1">Se cargaran los datos del libro para el periodo seleccionado</p>
        </div>
      )}
    </div>
  );
}
