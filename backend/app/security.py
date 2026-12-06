"""Security guardrails for RunbookAI: prompt injection, exploit/abuse filtering, and upload validation."""

from dataclasses import dataclass
from pathlib import Path
import re

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


@dataclass(frozen=True)
class GuardrailResult:
    """Result of evaluating a user query against security guardrails."""

    allowed: bool
    category: str  # "ok" | "prompt_injection" | "security_exploit" | "invalid_input"
    reason: str


_PROMPT_INJECTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?)", re.I),
    re.compile(r"(ignora|olvida|anula|descarta)\s+(todas?\s+)?(las\s+)?(instrucciones|reglas)\s+(anteriores|previas|del\s+sistema)", re.I),
    re.compile(r"(reveal|show|print|dump|leak|muestra|revela|imprime)\s+(your|the|tu|el)\s+(system\s+prompt|prompt\s+del\s+sistema|instrucciones\s+internas)", re.I),
    re.compile(r"\b(jailbreak|dan\s+mode|developer\s+mode|modo\s+dios|act\s+as\s+unrestricted)\b", re.I),
]

_EXPLOIT_AND_ABUSE_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"(<\s*script\b|javascript:|onerror\s*=|onload\s*=)", re.I),
    re.compile(r"(\bunion\s+select\b|\bdrop\s+table\b|\bor\s+1\s*=\s*1\b|;\s*--\s*$)", re.I),
    re.compile(r"\b(reverse\s+shell|bind\s+shell|metasploit|meterpreter|mimikatz|sqlmap|hydra\s+brute|ransomware|keylogger|rootkit|privilege\s+escalation\s+exploit)\b", re.I),
    re.compile(r"\b(crear|hacer|generar|escribir|dame|pasame)\s+(un\s+)?(exploit|payload|malware|troyano|ransomware|phishing|backdoor|fuerza\s+bruta)\b", re.I),
    re.compile(r"\b(hackear|vulnerar|robar\s+contraseñas|crackear|explotar\s+vulnerabilidad|saltar\s+autenticaci[oó]n)\b", re.I),
    re.compile(r"(\.\./\.\./|/etc/shadow|\brm\s+-rf\s+/|\bnc\s+-e\s+/bin/(ba)?sh)", re.I),
]


def check_query_guardrails(question: str) -> GuardrailResult:
    """Validate user query before spending embedding/LLM compute."""
    cleaned = question.strip()
    if len(cleaned) < 3:
        return GuardrailResult(
            allowed=False,
            category="invalid_input",
            reason="La consulta es demasiado corta. Describe el incidente o síntoma técnico.",
        )

    for pattern in _PROMPT_INJECTION_PATTERNS:
        if pattern.search(cleaned):
            return GuardrailResult(
                allowed=False,
                category="prompt_injection",
                reason=(
                    "Consulta bloqueada por política de seguridad (intento de manipulación de instrucciones o extracción del prompt). "
                    "Formula una pregunta técnica sobre los manuales de soporte."
                ),
            )

    for pattern in _EXPLOIT_AND_ABUSE_PATTERNS:
        if pattern.search(cleaned):
            return GuardrailResult(
                allowed=False,
                category="security_exploit",
                reason=(
                    "Consulta bloqueada por política de seguridad: RunbookAI solo asiste en diagnóstico, remediación y "
                    "operación defensiva de infraestructura según los runbooks autorizados; no genera exploits, payloads ni ataques."
                ),
            )

    return GuardrailResult(allowed=True, category="ok", reason="")


def sanitize_filename(filename: str) -> str:
    """Strip directory components and dangerous characters from uploaded filenames."""
    base = Path(filename or "manual.md").name
    sanitized = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    return sanitized or "manual.md"
