import { HealthResponse, ManualInfo, QueryResponse } from "../types";

export class ApiClient {
  constructor(private baseUrl: string) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/+$/, "")}${path}`;
  }

  async health(): Promise<HealthResponse> {
    const res = await fetch(this.url("/api/health"));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async listManuals(): Promise<ManualInfo[]> {
    const res = await fetch(this.url("/api/manuals"));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async uploadManual(file: File): Promise<{ manual: ManualInfo; message: string }> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(this.url("/api/manuals/upload"), {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || "Error al subir manual");
    }
    return res.json();
  }

  async seedRunbooks(): Promise<{ loaded_count: number; skipped_count: number }> {
    const res = await fetch(this.url("/api/manuals/seed"), { method: "POST" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || "Error al cargar runbooks");
    }
    return res.json();
  }

  async deleteManual(id: string): Promise<void> {
    const res = await fetch(this.url(`/api/manuals/${id}`), { method: "DELETE" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  async query(question: string, top_k = 4): Promise<QueryResponse> {
    const res = await fetch(this.url("/api/query"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, top_k }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || "Error al consultar RAG");
    }
    return res.json();
  }
}
