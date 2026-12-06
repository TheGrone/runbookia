"""ETL pipeline for extracting, cleaning, and chunking IT runbooks (PDF / Markdown / Text)."""

from dataclasses import dataclass
from io import BytesIO
import re
from pypdf import PdfReader


@dataclass(frozen=True)
class TextChunk:
    """Represents a cleaned, section-aware chunk ready for embedding."""

    chunk_index: int
    section: str
    page_or_chunk: str
    content: str


_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_TRAILING_SPACES_RE = re.compile(r"[ \t]+$", re.MULTILINE)
_HEADING_RE = re.compile(r"^(#{1,4})\s+(.+)$")


def clean_text(raw_text: str) -> str:
    """Normalize line endings, strip control chars, and collapse excessive blank lines."""
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL_CHARS_RE.sub("", text)
    text = _TRAILING_SPACES_RE.sub("", text)
    text = _MULTI_NEWLINE_RE.sub("\n\n", text)
    return text.strip()


def extract_title(text: str, fallback_filename: str) -> str:
    """Extract the first Markdown H1 heading or first non-empty line as title."""
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("# "):
            return stripped[2:].strip()
        return stripped[:120]
    return fallback_filename


def extract_segments(file_bytes: bytes, filename: str) -> tuple[list[tuple[str, str]], str]:
    """Extract (location_label, cleaned_text) segments from PDF, Markdown, or plain text."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(BytesIO(file_bytes))
        segments: list[tuple[str, str]] = []
        for idx, page in enumerate(reader.pages, start=1):
            page_text = clean_text(page.extract_text() or "")
            if page_text:
                segments.append((f"Pág. {idx}", page_text))
        full_text = "\n\n".join(text for _, text in segments)
        return segments, extract_title(full_text, filename)

    decoded = file_bytes.decode("utf-8", errors="replace")
    cleaned = clean_text(decoded)
    return [("Documento", cleaned)], extract_title(cleaned, filename)


def _split_large_block(block: str, max_chars: int, overlap: int) -> list[str]:
    """Split an oversized block into overlapping windows preferring line boundaries."""
    if len(block) <= max_chars:
        return [block]

    parts: list[str] = []
    start = 0
    while start < len(block):
        end = min(start + max_chars, len(block))
        if end < len(block):
            newline_pos = block.rfind("\n", start + max_chars // 2, end)
            if newline_pos != -1:
                end = newline_pos + 1
        chunk = block[start:end].strip()
        if chunk:
            parts.append(chunk)
        if end >= len(block):
            break
        start = max(end - overlap, start + 1)
    return parts


def chunk_segments(
    segments: list[tuple[str, str]],
    chunk_size: int = 900,
    chunk_overlap: int = 150,
) -> list[TextChunk]:
    """Split extracted segments into section-aware chunks preserving headings and code blocks."""
    chunks: list[TextChunk] = []
    chunk_idx = 0

    for location_label, text in segments:
        current_section = "Introducción"
        buffer: list[str] = []
        buffer_len = 0
        in_code_block = False

        def flush_buffer() -> None:
            nonlocal chunk_idx, buffer, buffer_len
            if not buffer:
                return
            joined = "\n\n".join(buffer).strip()
            for piece in _split_large_block(joined, chunk_size, chunk_overlap):
                loc = f"{location_label} · Chunk {chunk_idx + 1}" if location_label != "Documento" else f"Sección · Chunk {chunk_idx + 1}"
                chunks.append(
                    TextChunk(
                        chunk_index=chunk_idx,
                        section=current_section,
                        page_or_chunk=loc,
                        content=piece,
                    )
                )
                chunk_idx += 1
            buffer = []
            buffer_len = 0

        for paragraph in text.split("\n\n"):
            para = paragraph.strip()
            if not para:
                continue

            # Track fenced code blocks so headings inside bash examples aren't misread
            fence_count = para.count("```")
            first_line = para.splitlines()[0].strip()
            heading_match = _HEADING_RE.match(first_line) if not in_code_block else None

            if heading_match:
                if buffer:
                    flush_buffer()
                current_section = heading_match.group(2).strip()

            if buffer_len + len(para) + 2 > chunk_size and buffer and not in_code_block:
                flush_buffer()

            buffer.append(para)
            buffer_len += len(para) + 2

            if fence_count % 2 == 1:
                in_code_block = not in_code_block

        flush_buffer()

    return chunks


def run_etl_pipeline(
    file_bytes: bytes,
    filename: str,
    chunk_size: int = 900,
    chunk_overlap: int = 150,
) -> tuple[str, list[TextChunk]]:
    """Run full Extract -> Clean -> Chunk pipeline and return (title, chunks)."""
    segments, title = extract_segments(file_bytes, filename)
    chunks = chunk_segments(segments, chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    return title, chunks
