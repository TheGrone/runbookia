export type AppMode = "demo" | "local";

export interface HealthResponse {
  status: string;
  vector_backend: string;
  sqlite_vec_enabled: boolean;
  ollama_reachable: boolean;
  ollama_chat_model: string;
  ollama_embed_model: string;
  indexed_manuals: number;
  indexed_chunks: number;
}

export interface ManualInfo {
  id: string;
  filename: string;
  title: string;
  file_type: string;
  chunk_count: number;
  char_count: number;
  created_at: string;
  content?: string;
}

export interface Citation {
  manual_id: string;
  manual_title: string;
  filename: string;
  section: string;
  page_or_chunk: string;
  snippet: string;
  score: number;
}

export interface QueryResponse {
  question: string;
  answer: string;
  citations: Citation[];
  model: string;
  latency_ms: number;
  status?: "answered" | "out_of_scope" | "blocked";
  guardrail_reason?: string | null;
}
