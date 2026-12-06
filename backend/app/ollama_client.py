"""Async HTTP client for local Ollama embeddings and chat completion."""

import httpx
from .config import settings


class OllamaError(RuntimeError):
    """Raised when Ollama is unreachable or returns an unexpected response."""


class OllamaClient:
    """Thin async wrapper around Ollama REST API (/api/embed, /api/chat, /api/tags)."""

    def __init__(
        self,
        base_url: str | None = None,
        chat_model: str | None = None,
        embed_model: str | None = None,
    ) -> None:
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.chat_model = chat_model or settings.ollama_chat_model
        self.embed_model = embed_model or settings.ollama_embed_model

    async def is_reachable(self) -> bool:
        """Return True if Ollama responds on /api/tags."""
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                return resp.status_code == 200
        except httpx.HTTPError:
            return False

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate vector embeddings for a batch of texts using Ollama /api/embed."""
        if not texts:
            return []
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(
                    f"{self.base_url}/api/embed",
                    json={"model": self.embed_model, "input": texts},
                )
                resp.raise_for_status()
                data = resp.json()
                embeddings = data.get("embeddings")
                if not embeddings or len(embeddings) != len(texts):
                    raise OllamaError("Respuesta inválida de /api/embed")
                return embeddings
        except httpx.HTTPError as exc:
            raise OllamaError(
                f"No se pudo conectar con Ollama en {self.base_url} para generar embeddings: {exc}"
            ) from exc

    async def generate_answer(self, system_prompt: str, user_prompt: str) -> str:
        """Generate grounded resolution steps using Ollama /api/chat."""
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(
                    f"{self.base_url}/api/chat",
                    json={
                        "model": self.chat_model,
                        "stream": False,
                        "options": {"temperature": 0.15},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                content = data.get("message", {}).get("content", "").strip()
                if not content:
                    raise OllamaError("Ollama devolvió una respuesta vacía.")
                return content
        except httpx.HTTPError as exc:
            raise OllamaError(
                f"No se pudo conectar con Ollama en {self.base_url} para generar respuesta: {exc}"
            ) from exc
