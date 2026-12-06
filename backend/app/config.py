"""Application configuration loaded from environment variables."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for RunbookAI backend."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "RunbookAI"
    ollama_base_url: str = "http://localhost:11434"
    ollama_chat_model: str = "llama3.2"
    ollama_embed_model: str = "nomic-embed-text"

    # Vector store backend: "sqlite" or "postgres"
    vector_backend: str = "sqlite"
    sqlite_db_path: str = "./data/runbookai.db"
    postgres_dsn: str = "postgresql://runbook:runbook@localhost:5432/runbookai"

    # ETL & RAG parameters
    chunk_size: int = 900
    chunk_overlap: int = 150
    top_k: int = 4
    min_similarity_score: float = 0.38

    # Path to built-in seed runbooks
    seed_dir: str = str(Path(__file__).resolve().parents[2] / "data" / "runbooks")

    # CORS origins (comma-separated)
    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"


settings = Settings()
