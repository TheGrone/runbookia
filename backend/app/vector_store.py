"""Vector store abstraction supporting SQLite (sqlite-vec) and PostgreSQL (pgvector)."""

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
import struct
from typing import Protocol
import uuid

from .etl import TextChunk
from .schemas import ManualInfo


@dataclass(frozen=True)
class RetrievedChunk:
    """Chunk returned from similarity search with cosine similarity score."""

    manual_id: str
    manual_title: str
    filename: str
    section: str
    page_or_chunk: str
    content: str
    score: float


class VectorStore(Protocol):
    """Interface implemented by SQLite and PostgreSQL vector stores."""

    sqlite_vec_enabled: bool

    def init_schema(self, embedding_dim: int | None = None) -> None: ...
    def list_manuals(self) -> list[ManualInfo]: ...
    def manual_exists_by_filename(self, filename: str) -> bool: ...
    def add_manual(
        self,
        filename: str,
        title: str,
        file_type: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> ManualInfo: ...
    def delete_manual(self, manual_id: str) -> bool: ...
    def search(self, query_embedding: list[float], top_k: int = 4) -> list[RetrievedChunk]: ...
    def stats(self) -> tuple[int, int]: ...


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _serialize_f32(vector: list[float]) -> bytes:
    return struct.pack(f"<{len(vector)}f", *vector)


class SQLiteVectorStore:
    """SQLite vector store using sqlite-vec when available, with Python cosine fallback."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self.sqlite_vec_enabled = False
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON")
        self._try_load_sqlite_vec()

    def _try_load_sqlite_vec(self) -> None:
        try:
            import sqlite_vec  # type: ignore

            self._conn.enable_load_extension(True)
            sqlite_vec.load(self._conn)
            self._conn.enable_load_extension(False)
            self.sqlite_vec_enabled = True
        except Exception:
            self.sqlite_vec_enabled = False

    def init_schema(self, embedding_dim: int | None = None) -> None:
        self._conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS manuals (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                file_type TEXT NOT NULL,
                chunk_count INTEGER NOT NULL,
                char_count INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                manual_id TEXT NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
                chunk_index INTEGER NOT NULL,
                section TEXT NOT NULL,
                page_or_chunk TEXT NOT NULL,
                content TEXT NOT NULL,
                embedding_json TEXT NOT NULL
            );
            """
        )
        if self.sqlite_vec_enabled and embedding_dim:
            self._ensure_vec_table(embedding_dim)
        self._conn.commit()

    def _ensure_vec_table(self, embedding_dim: int) -> None:
        existing = self._conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='vec_chunks'"
        ).fetchone()
        if not existing:
            self._conn.execute(
                f"CREATE VIRTUAL TABLE vec_chunks USING vec0(chunk_id INTEGER PRIMARY KEY, embedding float[{embedding_dim}])"
            )

    def list_manuals(self) -> list[ManualInfo]:
        rows = self._conn.execute(
            "SELECT id, filename, title, file_type, chunk_count, char_count, created_at FROM manuals ORDER BY created_at DESC"
        ).fetchall()
        return [ManualInfo(**dict(row)) for row in rows]

    def manual_exists_by_filename(self, filename: str) -> bool:
        row = self._conn.execute(
            "SELECT 1 FROM manuals WHERE filename = ?", (filename,)
        ).fetchone()
        return row is not None

    def add_manual(
        self,
        filename: str,
        title: str,
        file_type: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> ManualInfo:
        if len(chunks) != len(embeddings):
            raise ValueError("La cantidad de chunks y embeddings no coincide.")

        manual_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()
        char_count = sum(len(c.content) for c in chunks)

        # Replace existing manual with the same filename to keep uploads idempotent
        self._conn.execute("DELETE FROM manuals WHERE filename = ?", (filename,))

        self._conn.execute(
            """
            INSERT INTO manuals (id, filename, title, file_type, chunk_count, char_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (manual_id, filename, title, file_type, len(chunks), char_count, created_at),
        )

        if self.sqlite_vec_enabled and embeddings:
            self._ensure_vec_table(len(embeddings[0]))

        for chunk, emb in zip(chunks, embeddings):
            cursor = self._conn.execute(
                """
                INSERT INTO chunks (manual_id, chunk_index, section, page_or_chunk, content, embedding_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    manual_id,
                    chunk.chunk_index,
                    chunk.section,
                    chunk.page_or_chunk,
                    chunk.content,
                    json.dumps(emb),
                ),
            )
            if self.sqlite_vec_enabled:
                self._conn.execute(
                    "INSERT INTO vec_chunks (chunk_id, embedding) VALUES (?, ?)",
                    (cursor.lastrowid, _serialize_f32(emb)),
                )

        self._conn.commit()
        return ManualInfo(
            id=manual_id,
            filename=filename,
            title=title,
            file_type=file_type,
            chunk_count=len(chunks),
            char_count=char_count,
            created_at=created_at,
        )

    def delete_manual(self, manual_id: str) -> bool:
        if self.sqlite_vec_enabled:
            chunk_ids = self._conn.execute(
                "SELECT id FROM chunks WHERE manual_id = ?", (manual_id,)
            ).fetchall()
            for row in chunk_ids:
                try:
                    self._conn.execute("DELETE FROM vec_chunks WHERE chunk_id = ?", (row["id"],))
                except sqlite3.OperationalError:
                    pass

        cur = self._conn.execute("DELETE FROM manuals WHERE id = ?", (manual_id,))
        self._conn.commit()
        return cur.rowcount > 0

    def search(self, query_embedding: list[float], top_k: int = 4) -> list[RetrievedChunk]:
        if self.sqlite_vec_enabled:
            has_vec = self._conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='vec_chunks'"
            ).fetchone()
            if has_vec:
                try:
                    rows = self._conn.execute(
                        """
                        SELECT c.manual_id, m.title AS manual_title, m.filename,
                               c.section, c.page_or_chunk, c.content, v.distance
                        FROM vec_chunks v
                        JOIN chunks c ON c.id = v.chunk_id
                        JOIN manuals m ON m.id = c.manual_id
                        WHERE v.embedding MATCH ? AND k = ?
                        ORDER BY v.distance
                        """,
                        (_serialize_f32(query_embedding), top_k),
                    ).fetchall()
                    return [
                        RetrievedChunk(
                            manual_id=r["manual_id"],
                            manual_title=r["manual_title"],
                            filename=r["filename"],
                            section=r["section"],
                            page_or_chunk=r["page_or_chunk"],
                            content=r["content"],
                            score=round(max(0.0, 1.0 - float(r["distance"])), 4),
                        )
                        for r in rows
                    ]
                except sqlite3.OperationalError:
                    pass

        rows = self._conn.execute(
            """
            SELECT c.manual_id, m.title AS manual_title, m.filename,
                   c.section, c.page_or_chunk, c.content, c.embedding_json
            FROM chunks c
            JOIN manuals m ON m.id = c.manual_id
            """
        ).fetchall()

        scored: list[RetrievedChunk] = []
        for r in rows:
            emb = json.loads(r["embedding_json"])
            score = _cosine_similarity(query_embedding, emb)
            scored.append(
                RetrievedChunk(
                    manual_id=r["manual_id"],
                    manual_title=r["manual_title"],
                    filename=r["filename"],
                    section=r["section"],
                    page_or_chunk=r["page_or_chunk"],
                    content=r["content"],
                    score=round(score, 4),
                )
            )
        scored.sort(key=lambda item: item.score, reverse=True)
        return scored[:top_k]

    def stats(self) -> tuple[int, int]:
        m_count = self._conn.execute("SELECT COUNT(*) FROM manuals").fetchone()[0]
        c_count = self._conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
        return int(m_count), int(c_count)


class PostgresVectorStore:
    """PostgreSQL vector store backed by pgvector."""

    def __init__(self, dsn: str) -> None:
        self.dsn = dsn
        self.sqlite_vec_enabled = False

    def _connect(self):
        import psycopg
        from pgvector.psycopg import register_vector

        conn = psycopg.connect(self.dsn)
        register_vector(conn)
        return conn

    def init_schema(self, embedding_dim: int | None = 768) -> None:
        dim = embedding_dim or 768
        with self._connect() as conn:
            conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS manuals (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL UNIQUE,
                    title TEXT NOT NULL,
                    file_type TEXT NOT NULL,
                    chunk_count INTEGER NOT NULL,
                    char_count INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                f"""
                CREATE TABLE IF NOT EXISTS chunks (
                    id SERIAL PRIMARY KEY,
                    manual_id TEXT NOT NULL REFERENCES manuals(id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL,
                    section TEXT NOT NULL,
                    page_or_chunk TEXT NOT NULL,
                    content TEXT NOT NULL,
                    embedding vector({dim}) NOT NULL
                )
                """
            )
            conn.commit()

    def list_manuals(self) -> list[ManualInfo]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, filename, title, file_type, chunk_count, char_count, created_at FROM manuals ORDER BY created_at DESC"
            ).fetchall()
            return [
                ManualInfo(
                    id=r[0],
                    filename=r[1],
                    title=r[2],
                    file_type=r[3],
                    chunk_count=r[4],
                    char_count=r[5],
                    created_at=r[6],
                )
                for r in rows
            ]

    def manual_exists_by_filename(self, filename: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT 1 FROM manuals WHERE filename = %s", (filename,)).fetchone()
            return row is not None

    def add_manual(
        self,
        filename: str,
        title: str,
        file_type: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> ManualInfo:
        manual_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()
        char_count = sum(len(c.content) for c in chunks)

        with self._connect() as conn:
            conn.execute("DELETE FROM manuals WHERE filename = %s", (filename,))
            conn.execute(
                """
                INSERT INTO manuals (id, filename, title, file_type, chunk_count, char_count, created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (manual_id, filename, title, file_type, len(chunks), char_count, created_at),
            )
            for chunk, emb in zip(chunks, embeddings):
                conn.execute(
                    """
                    INSERT INTO chunks (manual_id, chunk_index, section, page_or_chunk, content, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (manual_id, chunk.chunk_index, chunk.section, chunk.page_or_chunk, chunk.content, emb),
                )
            conn.commit()

        return ManualInfo(
            id=manual_id,
            filename=filename,
            title=title,
            file_type=file_type,
            chunk_count=len(chunks),
            char_count=char_count,
            created_at=created_at,
        )

    def delete_manual(self, manual_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM manuals WHERE id = %s", (manual_id,))
            conn.commit()
            return cur.rowcount > 0

    def search(self, query_embedding: list[float], top_k: int = 4) -> list[RetrievedChunk]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT c.manual_id, m.title, m.filename, c.section, c.page_or_chunk, c.content,
                       1 - (c.embedding <=> %s::vector) AS score
                FROM chunks c
                JOIN manuals m ON m.id = c.manual_id
                ORDER BY c.embedding <=> %s::vector
                LIMIT %s
                """,
                (query_embedding, query_embedding, top_k),
            ).fetchall()
            return [
                RetrievedChunk(
                    manual_id=r[0],
                    manual_title=r[1],
                    filename=r[2],
                    section=r[3],
                    page_or_chunk=r[4],
                    content=r[5],
                    score=round(float(r[6]), 4),
                )
                for r in rows
            ]

    def stats(self) -> tuple[int, int]:
        with self._connect() as conn:
            m_count = conn.execute("SELECT COUNT(*) FROM manuals").fetchone()[0]
            c_count = conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
            return int(m_count), int(c_count)


def create_vector_store(backend: str, sqlite_path: str, postgres_dsn: str) -> VectorStore:
    """Factory returning the configured vector store implementation."""
    if backend.lower() == "postgres":
        store: VectorStore = PostgresVectorStore(postgres_dsn)
    else:
        store = SQLiteVectorStore(sqlite_path)
    store.init_schema()
    return store
