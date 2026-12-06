"""FastAPI application entrypoint for RunbookAI."""

from pathlib import Path
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .etl import run_etl_pipeline
from .ollama_client import OllamaClient, OllamaError
from .rag import answer_query
from .schemas import (
    HealthResponse,
    ManualInfo,
    QueryRequest,
    QueryResponse,
    SeedResponse,
    UploadResponse,
)
from .security import MAX_UPLOAD_BYTES, sanitize_filename
from .vector_store import VectorStore, create_vector_store

ALLOWED_EXTENSIONS = {".pdf", ".md", ".markdown", ".txt"}


def create_app(
    store: VectorStore | None = None,
    ollama: OllamaClient | None = None,
) -> FastAPI:
    """Create and configure the FastAPI app (supports dependency injection for tests)."""
    app = FastAPI(
        title="RunbookAI API",
        description="Base de Conocimiento Inteligente para Soporte TI (RAG Local con Ollama)",
        version="1.0.0",
    )

    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    vector_store = store or create_vector_store(
        settings.vector_backend,
        settings.sqlite_db_path,
        settings.postgres_dsn,
    )
    ollama_client = ollama or OllamaClient()

    @app.get("/api/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        manual_count, chunk_count = vector_store.stats()
        reachable = await ollama_client.is_reachable()
        return HealthResponse(
            status="ok",
            vector_backend=settings.vector_backend,
            sqlite_vec_enabled=vector_store.sqlite_vec_enabled,
            ollama_reachable=reachable,
            ollama_chat_model=ollama_client.chat_model,
            ollama_embed_model=ollama_client.embed_model,
            indexed_manuals=manual_count,
            indexed_chunks=chunk_count,
        )

    @app.get("/api/manuals", response_model=list[ManualInfo])
    async def list_manuals() -> list[ManualInfo]:
        return vector_store.list_manuals()

    @app.post("/api/manuals/upload", response_model=UploadResponse)
    async def upload_manual(file: UploadFile = File(...)) -> UploadResponse:
        filename = sanitize_filename(file.filename or "manual.md")
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Formato no soportado ({ext}). Usa PDF, Markdown (.md) o texto (.txt).",
            )

        raw_bytes = await file.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="El archivo está vacío.")
        if len(raw_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="El archivo supera el límite máximo permitido de 10 MB.",
            )

        title, chunks = run_etl_pipeline(
            raw_bytes,
            filename,
            chunk_size=settings.chunk_size,
            chunk_overlap=settings.chunk_overlap,
        )
        if not chunks:
            raise HTTPException(status_code=422, detail="No se pudo extraer texto útil del archivo.")

        try:
            embeddings = await ollama_client.embed_texts([c.content for c in chunks])
        except OllamaError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        manual = vector_store.add_manual(
            filename=filename,
            title=title,
            file_type=ext.lstrip("."),
            chunks=chunks,
            embeddings=embeddings,
        )
        return UploadResponse(
            manual=manual,
            message=f"Manual indexado correctamente en {len(chunks)} fragmentos.",
        )

    @app.post("/api/manuals/seed", response_model=SeedResponse)
    async def seed_runbooks() -> SeedResponse:
        seed_path = Path(settings.seed_dir)
        if not seed_path.exists():
            raise HTTPException(status_code=404, detail=f"No existe el directorio {seed_path}")

        loaded: list[ManualInfo] = []
        skipped = 0
        for file_path in sorted(seed_path.glob("*.md")):
            if vector_store.manual_exists_by_filename(file_path.name):
                skipped += 1
                continue
            raw_bytes = file_path.read_bytes()
            title, chunks = run_etl_pipeline(
                raw_bytes,
                file_path.name,
                chunk_size=settings.chunk_size,
                chunk_overlap=settings.chunk_overlap,
            )
            try:
                embeddings = await ollama_client.embed_texts([c.content for c in chunks])
            except OllamaError as exc:
                raise HTTPException(status_code=503, detail=str(exc)) from exc

            manual = vector_store.add_manual(
                filename=file_path.name,
                title=title,
                file_type="md",
                chunks=chunks,
                embeddings=embeddings,
            )
            loaded.append(manual)

        return SeedResponse(
            loaded_count=len(loaded),
            skipped_count=skipped,
            manuals=loaded,
        )

    @app.delete("/api/manuals/{manual_id}")
    async def delete_manual(manual_id: str) -> dict[str, str]:
        deleted = vector_store.delete_manual(manual_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Manual no encontrado.")
        return {"status": "deleted", "id": manual_id}

    @app.post("/api/query", response_model=QueryResponse)
    async def query_runbooks(payload: QueryRequest) -> QueryResponse:
        try:
            return await answer_query(
                question=payload.question,
                store=vector_store,
                ollama=ollama_client,
                top_k=payload.top_k,
            )
        except OllamaError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    return app


app = create_app()
