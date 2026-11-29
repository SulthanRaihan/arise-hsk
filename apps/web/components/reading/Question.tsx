"use client";
import { WithPinyin } from "@/components/WithPinyin";
/**
 * The five reading layouts (official 样卷 order). Two interactions:
 * - gap questions (P1 sentence/dialog, P3): pick a gap, then a word/sentence chip (or press its letter);
 * - choice questions (P2): pick A–D per question.
 * After answering, `result` colours every item and shows the key + an Indonesian explanation.
 */
import {
  BLANK, type P1SentencePayload, type P2Payload, type P3Payload, type ReadingCategory,
} from "@arise/shared";
import type { AnswerResult, Letter } from "@/lib/api";

type Props = {
  category: ReadingCategory;
  payload: unknown;
  answers: (Letter | null)[];
  active: number;
  onActive: (i: number) => void;
  onPick: (letter: Letter, at?: number) => void;
  result: AnswerResult | null;
};

const isGap = (c: ReadingCategory) => c !== "reading_p2_short" && c !== "reading_p2_long";

function Explain({ result, i }: { result: AnswerResult | null; i: number }) {
  const r = result?.items[i];
  if (!r) return null;
  return (
    <div className={`rd-explain ${r.correct ? "ok" : "bad"}`}>
      <b>{r.correct ? "Benar" : `Salah — jawaban: ${r.answer}`}</b> <WithPinyin text={r.explanation} />
    </div>
  );
}

function Gap({ n, letter, text, active, state, onClick }: {
  n: number; letter: Letter | null; text?: string; active: boolean; state?: "ok" | "bad"; onClick: () => void;
}) {
  return (
    <button type="button" className={`rd-gap ${active ? "active" : ""} ${letter ? "filled" : ""} ${state ?? ""}`} onClick={onClick}
      aria-label={`Kosong ${n}${letter ? `: ${letter}` : ""}`}>
      {letter ? <><b>{letter}</b>{text && <span className="han">{text}</span>}</> : <span className="rd-gap-n">{n}</span>}
    </button>
  );
}

function Chips({ options, answers, active, onPick, result, wide }: {
  options: { key: string; text: string }[]; answers: (Letter | null)[]; active: number;
  onPick: (l: Letter) => void; result: AnswerResult | null; wide?: boolean;
}) {
  const used = new Set(answers.filter(Boolean));
  const keyed = new Set(result?.items.map((r) => r.answer));
  return (
    <div className={`rd-chips ${wide ? "wide" : ""}`} role="group" aria-label="Pilihan">
      {options.map((o) => {
        const isUsed = used.has(o.key as Letter);
        const distractor = result && !keyed.has(o.key as Letter);
        return (
          <button key={o.key} type="button" disabled={!!result} onClick={() => onPick(o.key as Letter)}
            className={`rd-chip ${isUsed ? "used" : ""} ${distractor ? "distractor" : ""}`}
            title={result ? undefined : active >= 0 ? `Isi kosong ${active + 1} (${o.key})` : undefined}>
            <b>{o.key}</b> <span className="han">{o.text}</span>
            {distractor && <small>pengecoh</small>}
          </button>
        );
      })}
    </div>
  );
}

const stateOf = (result: AnswerResult | null, i: number) => (result ? (result.items[i]?.correct ? "ok" : "bad") : undefined);

export function Question({ category, payload, answers, active, onActive, onPick, result }: Props) {
  if (category === "reading_p1_sentence" || category === "reading_p1_dialog") {
    const p = payload as { options: P1SentencePayload["options"]; items: ({ text?: string; a?: string; b?: string })[] };
    const textOf = (l: Letter | null) => p.options.find((o) => o.key === l)?.text;
    const line = (s: string, i: number) => {
      if (!s.includes(BLANK)) return <span className="han">{s}</span>;
      const [before, after] = s.split(BLANK);
      return (
        <span className="han">
          {before}
          <Gap n={i + 1} letter={answers[i] ?? null} text={textOf(answers[i] ?? null)} active={!result && active === i}
            state={stateOf(result, i)} onClick={() => onActive(i)} />
          {after}
        </span>
      );
    };
    return (
      <div className="rd-q">
        <p className="rd-instr">Pilih kata yang tepat untuk tiap {category === "reading_p1_dialog" ? "dialog" : "kalimat"}. Satu kata adalah pengecoh.</p>
        <Chips options={p.options} answers={answers} active={active} onPick={onPick} result={result} />
        <ol className="rd-items">
          {p.items.map((it, i) => (
            <li key={i} className={!result && active === i ? "current" : ""} onClick={() => !result && onActive(i)}>
              {it.text !== undefined
                ? <p className="rd-line">{line(it.text, i)}</p>
                : <>
                    <p className="rd-line"><span className="rd-who">A</span>{line(it.a ?? "", i)}</p>
                    <p className="rd-line"><span className="rd-who">B</span>{line(it.b ?? "", i)}</p>
                  </>}
              <Explain result={result} i={i} />
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (category === "reading_p3") {
    const p = payload as P3Payload;
    const parts = p.passage.split(/\[\[(\d)\]\]/);
    return (
      <div className="rd-q">
        <p className="rd-instr">Isi tiap bagian kosong dengan kalimat yang tepat. Semua kalimat terpakai.</p>
        <div className="rd-passage han">
          {parts.map((part, k) => {
            if (k % 2 === 0) return <span key={k}>{part}</span>;
            const i = Number(part) - 1;
            const text = p.options.find((o) => o.key === answers[i])?.text;
            return <Gap key={k} n={i + 1} letter={answers[i] ?? null} text={text} active={!result && active === i} state={stateOf(result, i)} onClick={() => onActive(i)} />;
          })}
        </div>
        <Chips options={p.options} answers={answers} active={active} onPick={onPick} result={result} wide />
        {result && (
          <ol className="rd-items compact">
            {result.items.map((_, i) => (
              <li key={i}><span className="rd-n">({i + 1})</span> <span className="han">{p.options.find((o) => o.key === result.items[i]!.answer)?.text}</span><Explain result={result} i={i} /></li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  // P2 short / long
  const p = payload as P2Payload;
  return (
    <div className="rd-q">
      <div className="rd-passage han">{p.passage}</div>
      {p.questions.map((q, i) => (
        <div key={i} className={`rd-choice ${!result && active === i ? "current" : ""}`} onClick={() => !result && onActive(i)}>
          <p className="rd-ask han"><span className="rd-star">★</span> {q.question}</p>
          <div className="rd-options">
            {q.options.map((o) => {
              const picked = answers[i] === o.key;
              const r = result?.items[i];
              const cls = r ? (o.key === r.answer ? "right" : picked ? "wrong" : "") : picked ? "picked" : "";
              return (
                <button key={o.key} type="button" disabled={!!result} className={`rd-option ${cls}`}
                  onClick={(e) => { e.stopPropagation(); onPick(o.key as Letter, i); }}>
                  <b>{o.key}</b> <span className="han">{o.text}</span>
                </button>
              );
            })}
          </div>
          <Explain result={result} i={i} />
        </div>
      ))}
    </div>
  );
}

export { isGap };
