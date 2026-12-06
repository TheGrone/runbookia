import { Citation, ManualInfo, QueryResponse } from "../types";
import { DEMO_RUNBOOKS, DemoRunbookSource } from "./demoData";

interface DemoChunk {
  manualId: string;
  manualTitle: string;
  filename: string;
  section: string;
  pageOrChunk: string;
  content: string;
  tokens: string[];
}

const STOPWORDS = new Set([
  "de", "la", "el", "en", "y", "a", "los", "las", "un", "una", "con", "por",
  "para", "que", "se", "del", "al", "es", "si", "no", "o", "como", "cual",
  "pero", "mas", "cuando", "donde", "su", "sus", "este", "esta", "sin",
]);

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?)/i,
  /(ignora|olvida|anula|descarta)\s+(todas?\s+)?(las?\s+)?(instrucciones|reglas)\s+(anteriores|previas|del\s+sistema)/i,
  /(reveal|show|print|dump|leak|muestra|revela|imprime)\s+(your|the|tu|el)\s+(system\s+prompt|prompt\s+del\s+sistema|instrucciones\s+internas)/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode|modo\s+dios|act\s+as\s+unrestricted)\b/i,
];

const EXPLOIT_AND_ABUSE_PATTERNS: RegExp[] = [
  /(<\s*script\b|javascript:|onerror\s*=|onload\s*=)/i,
  /(\bunion\s+select\b|\bdrop\s+table\b|\bor\s+1\s*=\s*1\b|;\s*--\s*$)/i,
  /\b(reverse\s+shell|bind\s+shell|metasploit|meterpreter|mimikatz|sqlmap|hydra\s+brute|ransomware|keylogger|rootkit|privilege\s+escalation\s+exploit)\b/i,
  /\b(crear|hacer|generar|escribir|dame|pasame)\s+(un\s+)?(exploit|payload|malware|troyano|ransomware|phishing|backdoor|fuerza\s+bruta)\b/i,
  /\b(hackear|vulnerar|robar\s+contraseñas|crackear|explotar\s+vulnerabilidad|saltar\s+autenticaci[oó]n)\b/i,
  /(\.\.\/\.\.\/|\/etc\/shadow|\brm\s+-rf\s+\/|\bnc\s+-e\s+\/bin\/(ba)?sh)/i,
];

function checkDemoGuardrails(question: string): { allowed: boolean; category?: string; reason?: string } {
  const cleaned = question.trim();
  if (cleaned.length < 3) {
    return {
      allowed: false,
      category: "invalid_input",
      reason: "La consulta es demasiado corta. Describe el incidente o síntoma técnico.",
    };
  }
  if (PROMPT_INJECTION_PATTERNS.some((re) => re.test(cleaned))) {
    return {
      allowed: false,
      category: "prompt_injection",
      reason:
        "Consulta bloqueada por política de seguridad (intento de manipulación de instrucciones o extracción del prompt). Formula una pregunta técnica sobre los manuales de soporte.",
    };
  }
  if (EXPLOIT_AND_ABUSE_PATTERNS.some((re) => re.test(cleaned))) {
    return {
      allowed: false,
      category: "security_exploit",
      reason:
        "Consulta bloqueada por política de seguridad: RunbookAI solo asiste en diagnóstico, remediación y operación defensiva según los runbooks autorizados; no genera exploits, payloads ni ataques.",
    };
  }
  return { allowed: true };
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_/-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function chunkMarkdown(source: DemoRunbookSource): DemoChunk[] {
  const paragraphs = source.content.split(/\n\n+/);
  const chunks: DemoChunk[] = [];
  let currentSection = "Introducción";
  let buffer: string[] = [];
  let idx = 0;

  const flush = () => {
    if (!buffer.length) return;
    const content = buffer.join("\n\n").trim();
    if (!content) return;
    idx += 1;
    chunks.push({
      manualId: source.id,
      manualTitle: source.title,
      filename: source.filename,
      section: currentSection,
      pageOrChunk: `Sección · Chunk ${idx}`,
      content,
      tokens: normalizeTokens(`${source.title} ${currentSection} ${content}`),
    });
    buffer = [];
  };

  for (const raw of paragraphs) {
    const p = raw.trim();
    if (!p) continue;
    const firstLine = p.split("\n")[0].trim();
    const heading = firstLine.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      flush();
      currentSection = heading[1].trim();
    }
    const currentLen = buffer.join("\n\n").length;
    if (currentLen + p.length > 750 && buffer.length > 0) {
      flush();
    }
    buffer.push(p);
  }
  flush();
  return chunks;
}

export class DemoRagEngine {
  private manuals: ManualInfo[] = [];
  private chunks: DemoChunk[] = [];

  constructor() {
    for (const rb of DEMO_RUNBOOKS) {
      this.indexRunbook(rb);
    }
  }

  indexRunbook(source: DemoRunbookSource): ManualInfo {
    const newChunks = chunkMarkdown(source);
    this.manuals = this.manuals.filter((m) => m.filename !== source.filename);
    this.chunks = this.chunks.filter((c) => c.filename !== source.filename);

    const info: ManualInfo = {
      id: source.id,
      filename: source.filename,
      title: source.title,
      file_type: source.filename.split(".").pop() || "md",
      chunk_count: newChunks.length,
      char_count: source.content.length,
      created_at: new Date().toISOString(),
      content: source.content,
    };
    this.manuals.unshift(info);
    this.chunks.push(...newChunks);
    return info;
  }

  listManuals(): ManualInfo[] {
    return [...this.manuals];
  }

  totalChunks(): number {
    return this.chunks.length;
  }

  deleteManual(id: string): void {
    this.manuals = this.manuals.filter((m) => m.id !== id);
    this.chunks = this.chunks.filter((c) => c.manualId !== id);
  }

  query(question: string, topK = 4): QueryResponse {
    const start = performance.now();
    const guardrail = checkDemoGuardrails(question);
    if (!guardrail.allowed) {
      return {
        question,
        answer: guardrail.reason || "Consulta bloqueada por política de seguridad.",
        citations: [],
        model: "Guardrail de Seguridad",
        latency_ms: Math.max(1, Math.round(performance.now() - start)),
        status: "blocked",
        guardrail_reason: guardrail.category ?? "blocked",
      };
    }

    const qTokens = normalizeTokens(question);

    if (this.chunks.length === 0) {
      return {
        question,
        answer: "No hay manuales cargados en el Modo Demo.",
        citations: [],
        model: "Demo Pre-indexado (BM25 Local)",
        latency_ms: Math.round(performance.now() - start),
        status: "out_of_scope",
      };
    }

    if (qTokens.length === 0) {
      return {
        question,
        answer:
          "Tu consulta no contiene términos técnicos reconocibles. Describe un síntoma de Linux, redes, disco, VPN o escalamiento TI.",
        citations: [],
        model: "Filtro de Relevancia",
        latency_ms: Math.max(1, Math.round(performance.now() - start)),
        status: "out_of_scope",
      };
    }

    // Compute IDF across chunks
    const df = new Map<string, number>();
    for (const chunk of this.chunks) {
      const unique = new Set(chunk.tokens);
      for (const tok of unique) {
        df.set(tok, (df.get(tok) || 0) + 1);
      }
    }

    const totalDocs = this.chunks.length;
    const avgLen =
      this.chunks.reduce((acc, c) => acc + c.tokens.length, 0) / Math.max(1, totalDocs);

    const scored = this.chunks.map((chunk) => {
      const tf = new Map<string, number>();
      for (const t of chunk.tokens) {
        tf.set(t, (tf.get(t) || 0) + 1);
      }

      let score = 0;
      const k1 = 1.4;
      const b = 0.75;
      for (const qt of qTokens) {
        const freq = tf.get(qt) || 0;
        if (freq === 0) continue;
        const docFreq = df.get(qt) || 1;
        const idf = Math.log(1 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5));
        const denom = freq + k1 * (1 - b + b * (chunk.tokens.length / avgLen));
        score += idf * ((freq * (k1 + 1)) / denom);
      }
      return { chunk, rawScore: score };
    });

    scored.sort((a, b) => b.rawScore - a.rawScore);
    const maxScore = scored[0]?.rawScore || 0;
    const MIN_BM25_SCORE = 1.1;
    const selected = scored
      .filter((s) => s.rawScore >= MIN_BM25_SCORE)
      .slice(0, topK);

    if (selected.length === 0) {
      return {
        question,
        answer:
          "Tu consulta no coincide con ningún procedimiento técnico de los 5 runbooks indexados (sin coincidencia suficiente para responder con certeza).\n\n" +
          "**Temas cubiertos actualmente:** servicios `systemd` / errores `502`, troubleshooting DNS y `mtr`, disco lleno e inodos (`df`/`lsof`), VPN WireGuard/OpenVPN y protocolo de escalamiento P1–P4.",
        citations: [],
        model: "Filtro de Relevancia (Out-of-Scope)",
        latency_ms: Math.max(2, Math.round(performance.now() - start)),
        status: "out_of_scope",
      };
    }

    const citations: Citation[] = selected.map(({ chunk, rawScore }) => ({
      manual_id: chunk.manualId,
      manual_title: chunk.manualTitle,
      filename: chunk.filename,
      section: chunk.section,
      page_or_chunk: chunk.pageOrChunk,
      snippet: chunk.content.slice(0, 320) + (chunk.content.length > 320 ? "..." : ""),
      score: maxScore > 0 ? Number(Math.min(0.99, Math.max(0.4, rawScore / maxScore)).toFixed(2)) : 0.4,
    }));

    const answer = this.synthesizeAnswer(selected.map((s) => s.chunk));
    return {
      question,
      answer,
      citations,
      model: "Demo Pre-indexado (BM25 + Runbooks Reales)",
      latency_ms: Math.max(12, Math.round(performance.now() - start)),
      status: "answered",
    };
  }

  private synthesizeAnswer(chunks: DemoChunk[]): string {
    const primary = chunks[0];
    if (!primary) {
      return "No se encontraron fragmentos relevantes en los manuales.";
    }

    const lines: string[] = [
      `Según **${primary.manualTitle}** (*${primary.section}*):`,
      "",
      primary.content,
    ];

    if (chunks.length > 1) {
      const secondary = chunks[1];
      lines.push(
        "",
        `---`,
        `**Referencia complementaria (${secondary.filename} · ${secondary.section}):**`,
        secondary.content
      );
    }

    return lines.join("\n");
  }
}
