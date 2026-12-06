"""Pydantic schemas for RunbookAI API requests and responses."""

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    vector_backend: str
    sqlite_vec_enabled: bool = False
    ollama_reachable: bool
    ollama_chat_model: str
    ollama_embed_model: str
    indexed_manuals: int
    indexed_chunks: int


class ManualInfo(BaseModel):
    id: str
    filename: str
    title: str
    file_type: str
    chunk_count: int
    char_count: int
    created_at: str


class UploadResponse(BaseModel):
    manual: ManualInfo
    message: str


class SeedResponse(BaseModel):
    loaded_count: int
    skipped_count: int
    manuals: list[ManualInfo]


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=2000)
    top_k: int = Field(default=4, ge=1, le=10)


class Citation(BaseModel):
    manual_id: str
    manual_title: str
    filename: str
    section: str
    page_or_chunk: str
    snippet: str
    score: float


class QueryResponse(BaseModel):
    question: str
    answer: str
    citations: list[Citation]
    model: str
    latency_ms: int
    status: str = "answered"  # "answered" | "out_of_scope" | "blocked"
    guardrail_reason: str | None = None
