import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Cpu,
  Database,
  FileText,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { ApiClient } from "./api/client";
import { FormattedAnswer } from "./components/FormattedAnswer";
import { QUICK_QUERIES } from "./demo/demoData";
import { DemoRagEngine } from "./demo/demoRagEngine";
import { AppMode, HealthResponse, ManualInfo, QueryResponse } from "./types";

type ActiveTab = "assistant" | "manuals" | "architecture";

export default function App() {
  const demoEngine = useMemo(() => new DemoRagEngine(), []);
  const [mode, setMode] = useState<AppMode>("demo");
  const [apiUrl, setApiUrl] = useState<string>("http://localhost:8000");
  const [activeTab, setActiveTab] = useState<ActiveTab>("assistant");

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [manuals, setManuals] = useState<ManualInfo[]>(() => demoEngine.listManuals());
  const [selectedManual, setSelectedManual] = useState<ManualInfo | null>(null);

  const [question, setQuestion] = useState<string>("");
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [response, setResponse] = useState<QueryResponse | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const apiClient = useMemo(() => new ApiClient(apiUrl), [apiUrl]);

  const refreshLocalState = async () => {
    setLocalError(null);
    try {
      const [h, list] = await Promise.all([apiClient.health(), apiClient.listManuals()]);
      setHealth(h);
      setManuals(list);
    } catch (err) {
      setHealth(null);
      setManuals([]);
      setLocalError(
        err instanceof Error
          ? `Backend local no disponible en ${apiUrl} (${err.message}). Puedes seguir usando el Modo Demo.`
          : "Backend local no disponible."
      );
    }
  };

  useEffect(() => {
    if (mode === "demo") {
      setLocalError(null);
      setHealth(null);
      setManuals(demoEngine.listManuals());
    } else {
      void refreshLocalState();
    }
  }, [mode, apiUrl]);

  const handleQuery = async (customQuestion?: string) => {
    const q = (customQuestion ?? question).trim();
    if (q.length < 3) return;
    if (customQuestion) setQuestion(customQuestion);

    setIsQuerying(true);
    setStatusBanner(null);

    try {
      if (mode === "demo") {
        const res = demoEngine.query(q, 4);
        setResponse(res);
      } else {
        const res = await apiClient.query(q, 4);
        setResponse(res);
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Error al ejecutar consulta.");
    } finally {
      setIsQuerying(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setStatusBanner(null);

    try {
      if (mode === "demo") {
        if (file.name.toLowerCase().endsWith(".pdf")) {
          setStatusBanner(
            "La extracción de PDF requiere el pipeline Python (pypdf) en Modo Local. En Modo Demo puedes probar subiendo archivos .md o .txt."
          );
        } else {
          const text = await file.text();
          const info = demoEngine.indexRunbook({
            id: `demo-custom-${Date.now()}`,
            filename: file.name,
            title: file.name.replace(/\.[^.]+$/, ""),
            content: text,
          });
          setManuals(demoEngine.listManuals());
          setStatusBanner(`"${info.filename}" indexado en Modo Demo (${info.chunk_count} fragmentos).`);
        }
      } else {
        const res = await apiClient.uploadManual(file);
        setStatusBanner(res.message);
        await refreshLocalState();
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Error al subir archivo.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSeedLocal = async () => {
    setIsUploading(true);
    setStatusBanner(null);
    try {
      const res = await apiClient.seedRunbooks();
      setStatusBanner(
        `Runbooks cargados: ${res.loaded_count} nuevos, ${res.skipped_count} ya existentes.`
      );
      await refreshLocalState();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Error al cargar runbooks.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteManual = async (id: string) => {
    if (mode === "demo") {
      demoEngine.deleteManual(id);
      setManuals(demoEngine.listManuals());
    } else {
      await apiClient.deleteManual(id);
      await refreshLocalState();
    }
    if (selectedManual?.id === id) setSelectedManual(null);
  };

  const totalChunks =
    mode === "demo"
      ? demoEngine.totalChunks()
      : health?.indexed_chunks ?? manuals.reduce((acc, m) => acc + m.chunk_count, 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Terminal className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">RunbookAI</h1>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 border border-emerald-500/25">
                  RAG Soporte TI
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Base de Conocimiento Operativa · Ollama + ETL Python + Vector Search
              </p>
            </div>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => setMode("demo")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "demo"
                  ? "bg-emerald-500 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Modo Demo (Offline)
            </button>
            <button
              type="button"
              onClick={() => setMode("local")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "local"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              Motor Local (Ollama)
            </button>
          </div>
        </div>

        {/* Status Bar & Navigation */}
        <div className="border-t border-slate-900 bg-slate-900/40">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2">
            <nav className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("assistant")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === "assistant"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                Asistente RAG
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("manuals")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === "manuals"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Manuales ({manuals.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("architecture")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === "architecture"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Pipeline ETL & Stack
              </button>
            </nav>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>{manuals.length} manuales · {totalChunks} chunks</span>
              {mode === "demo" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300 border border-emerald-500/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  5 Runbooks Precargados
                </span>
              ) : health ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-sky-300 border border-sky-500/20">
                  <Wifi className="h-3 w-3" />
                  {health.ollama_reachable ? `Ollama (${health.ollama_chat_model})` : "API OK · Ollama offline"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-amber-300 border border-amber-500/20">
                  <WifiOff className="h-3 w-3" />
                  Sin conexión local
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {/* Local Mode Connection Bar */}
        {mode === "local" && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-300">FastAPI Endpoint:</span>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void refreshLocalState()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
              >
                <RefreshCw className="h-3 w-3" />
                Reconectar
              </button>
            </div>
            {health && (
              <div className="flex items-center gap-2 text-slate-400">
                <span>Vector DB: <strong className="text-slate-200">{health.vector_backend}</strong></span>
                {health.sqlite_vec_enabled && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    sqlite-vec
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleSeedLocal()}
                  disabled={isUploading}
                  className="rounded-lg bg-sky-500/15 px-2.5 py-1 font-medium text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  Cargar 5 Runbooks Base
                </button>
              </div>
            )}
          </div>
        )}

        {localError && mode === "local" && (
          <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            {localError}
          </div>
        )}

        {statusBanner && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <span>{statusBanner}</span>
            <button type="button" onClick={() => setStatusBanner(null)} className="text-emerald-300 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: RAG ASSISTANT */}
        {activeTab === "assistant" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-8">
              {/* Query Box */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 shadow-lg">
                <label htmlFor="query-input" className="block text-sm font-semibold text-slate-200">
                  Describe el incidente o síntoma técnico
                </label>
                <p className="mt-0.5 text-xs text-slate-400">
                  RunbookAI buscará en los manuales indexados y devolverá los pasos exactos citando la fuente.
                </p>

                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    id="query-input"
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleQuery();
                    }}
                    placeholder="Ej: El servidor web devuelve 502 y systemd dice failed..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleQuery()}
                    disabled={isQuerying || question.trim().length < 3}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isQuerying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    Consultar
                  </button>
                </div>

                {/* Quick Try Prompts */}
                <div className="mt-4">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Consultas rápidas de mesa de ayuda:
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {QUICK_QUERIES.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleQuery(q)}
                        className="rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-left text-xs text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Answer Panel */}
              {response ? (
                <div
                  className={`rounded-2xl border p-5 ${
                    response.status === "blocked"
                      ? "border-rose-500/40 bg-rose-950/20"
                      : response.status === "out_of_scope"
                      ? "border-amber-500/40 bg-amber-950/15"
                      : "border-slate-800 bg-slate-900/60"
                  }`}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      {response.status === "blocked" ? (
                        <ShieldAlert className="h-4 w-4 text-rose-400" />
                      ) : (
                        <span
                          className={`h-2 w-2 rounded-full ${
                            response.status === "out_of_scope" ? "bg-amber-400" : "bg-emerald-400"
                          }`}
                        />
                      )}
                      <h2 className="text-sm font-semibold text-white">
                        {response.status === "blocked"
                          ? "Bloqueado por Guardrail de Seguridad"
                          : response.status === "out_of_scope"
                          ? "Fuera de Alcance · Sin Coincidencias"
                          : "Procedimiento Recomendado"}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">{response.model}</span>
                      <span>{response.latency_ms} ms</span>
                    </div>
                  </div>
                  <FormattedAnswer text={response.answer} />
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/20 p-10 text-center">
                  <Search className="mx-auto h-8 w-8 text-slate-600" />
                  <p className="mt-3 text-sm font-medium text-slate-300">
                    Selecciona una consulta rápida o escribe un problema técnico
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {mode === "demo"
                      ? "Modo Demo activo: 5 runbooks reales de Linux, Redes, VPN y Escalamiento P1–P4 listos para consultar."
                      : "Modo Local activo: las consultas se vectorizan con Ollama y se buscan en SQLite/PostgreSQL."}
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Citations */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <FileText className="h-4 w-4 text-emerald-400" />
                  Citas del Manual Fuente
                </h3>
                {!response || response.citations.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    Aquí aparecerán los fragmentos exactos recuperados por similitud vectorial con su puntaje de relevancia.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {response.citations.map((cit, idx) => (
                      <div
                        key={`${cit.manual_id}-${idx}`}
                        className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-emerald-300">{cit.filename}</span>
                          <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                            {(cit.score * 100).toFixed(0)}% match
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-slate-300">
                          {cit.section} · <span className="text-slate-500">{cit.page_or_chunk}</span>
                        </p>
                        <p className="mt-2 line-clamp-4 font-mono text-[11px] leading-relaxed text-slate-400">
                          {cit.snippet}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MANUALS MANAGEMENT */}
        {activeTab === "manuals" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-sm font-semibold text-white">Subir Manual Operativo</h2>
                <p className="mt-1 text-xs text-slate-400">
                  {mode === "demo"
                    ? "En Modo Demo puedes cargar archivos .md o .txt para probar el chunking y búsqueda en vivo."
                    : "Sube archivos .pdf, .md o .txt al pipeline ETL en Python + embeddings con Ollama."}
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.md,.markdown,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 px-4 py-6 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/10 disabled:opacity-50"
                >
                  {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Seleccionar PDF o Markdown (.pdf, .md, .txt)
                </button>
              </div>

              <div className="space-y-2.5">
                {manuals.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => setSelectedManual(m)}
                    className={`cursor-pointer rounded-xl border p-3.5 transition ${
                      selectedManual?.id === m.id
                        ? "border-emerald-500/50 bg-slate-900"
                        : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-100">{m.title}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {m.filename} · {m.chunk_count} chunks · {(m.char_count / 1000).toFixed(1)} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteManual(m.id);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                        title="Eliminar manual"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                {selectedManual ? (
                  <>
                    <div className="mb-3 border-b border-slate-800 pb-3">
                      <h3 className="text-sm font-semibold text-white">{selectedManual.title}</h3>
                      <p className="mt-0.5 font-mono text-xs text-slate-400">
                        {selectedManual.filename} · {selectedManual.chunk_count} fragmentos indexados
                      </p>
                    </div>
                    {selectedManual.content ? (
                      <div className="max-h-135 overflow-y-auto pr-2">
                        <FormattedAnswer text={selectedManual.content} />
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Manual indexado en la base vectorial local ({selectedManual.chunk_count} chunks).
                      </p>
                    )}
                  </>
                ) : (
                  <div className="py-16 text-center text-xs text-slate-500">
                    Haz clic en un manual de la lista para inspeccionar su contenido y metadatos.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ARCHITECTURE & ETL PIPELINE */}
        {activeTab === "architecture" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-base font-semibold text-white">Arquitectura RAG Local & Pipeline ETL</h2>
              <p className="mt-1 text-xs text-slate-400">
                Diseñado 100% con stack Open Source para ejecutarse on-premise sin fuga de datos ni costos por token.
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <FileText className="h-5 w-5 text-emerald-400" />
                  <h3 className="mt-2.5 text-xs font-semibold text-white">1. Ingesta & Limpieza (ETL)</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    <code>pypdf</code> y parser Markdown normalizan saltos de línea, eliminan caracteres de control y dividen en chunks respetando secciones y bloques de código.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <Cpu className="h-5 w-5 text-sky-400" />
                  <h3 className="mt-2.5 text-xs font-semibold text-white">2. Embeddings Locales</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Ollama genera vectores semánticos localmente con <code>nomic-embed-text</code> vía <code>/api/embed</code>.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <Database className="h-5 w-5 text-violet-400" />
                  <h3 className="mt-2.5 text-xs font-semibold text-white">3. Almacenamiento Vectorial</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Búsqueda por similitud coseno en <code>SQLite (sqlite-vec)</code> o <code>PostgreSQL (pgvector)</code>.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <Terminal className="h-5 w-5 text-amber-400" />
                  <h3 className="mt-2.5 text-xs font-semibold text-white">4. Generación Grounded</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    <code>llama3.2</code> redacta pasos exactos de resolución usando solo los top-k fragmentos recuperados y citando el manual fuente.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
