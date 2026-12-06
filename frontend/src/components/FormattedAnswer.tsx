import React from "react";

interface FormattedAnswerProps {
  text: string;
}

function renderInline(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[0.85em] text-emerald-300 border border-slate-700/80"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const FormattedAnswer: React.FC<FormattedAnswerProps> = ({ text }) => {
  const blocks: React.ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <div key={`code-${i}`} className="my-3 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950">
          {lang && (
            <div className="border-b border-slate-800 bg-slate-900/80 px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-emerald-300">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    if (line.trim() === "---") {
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-slate-800" />);
      i += 1;
      continue;
    }

    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      blocks.push(
        <h4 key={`h-${i}`} className="mt-3 mb-1.5 text-sm font-semibold text-sky-300">
          {renderInline(hMatch[2])}
        </h4>
      );
      i += 1;
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1.5 text-sm leading-relaxed text-slate-200">
        {renderInline(line)}
      </p>
    );
    i += 1;
  }

  return <div>{blocks}</div>;
};
