import { useEffect, useState } from 'react';
import { ArrowUpRight, Github } from 'lucide-react';

// Numbers from github.com/foqunty/fitkoc-finetune (results/). Local evaluation with Ollama, GGUF q4_k_m,
// temperature 0, on an Apple M4: tool-call test on the 30 hand-written test conversations (100 assistant turns,
// 21 need a tool) and the Week 4 Turkish summary benchmark (150 questions).
type Row = { model: string; ft: boolean; bench: number | null; tool: number | null; args: number | null; lenient: number | null; unnecessary: string; missed: string; invented: string; format: number | null };
// scorer v2, hand-written test set with tool results recomputed by the current tool code
export const results: Row[] = [
  { model: 'Qwen3-4B', ft: false, tool: 71.4, args: 0, lenient: 42.9, unnecessary: '5 / 79', missed: '6 / 21', invented: '16 / 20', format: 0, bench: 2.0 },
  { model: 'Qwen3-4B + LoRA (v3)', ft: true, tool: 57.1, args: 28.6, lenient: 42.9, unnecessary: '32 / 79', missed: '4 / 21', invented: '19 / 49', format: 2, bench: 15.3 },
  { model: 'Qwen3-4B + LoRA (v4)', ft: true, tool: 71.4, args: 33.3, lenient: 47.6, unnecessary: '26 / 79', missed: '3 / 21', invented: '16 / 44', format: 1, bench: null },
  { model: 'Llama-3.2-3B', ft: false, tool: 4.8, args: 0, lenient: 4.8, unnecessary: '37 / 79', missed: '8 / 21', invented: '24 / 50', format: 38, bench: 58.7 },
  { model: 'Llama-3.2-3B + LoRA', ft: true, tool: 52.4, args: 9.5, lenient: 38.1, unnecessary: '28 / 79', missed: '3 / 21', invented: '7 / 46', format: 11, bench: 51.3 },
];
// 25 balanced scenarios (AI-written, evaluation only) + end-to-end check with the model's own call
type Scen = { model: string; ft: boolean; tool: number; missed: string; unnecessary: string; asks: string; ran: string; met: string };
export const scenarios: Scen[] = [
  { model: 'Qwen3-4B', ft: false, tool: 27.3, missed: '8 / 11', unnecessary: '0 / 14', asks: '8 / 8', ran: '3 / 11', met: '2 / 11' },
  { model: 'Qwen3-4B + LoRA (v3)', ft: true, tool: 90.9, missed: '1 / 11', unnecessary: '2 / 14', asks: '6 / 8', ran: '10 / 11', met: '6 / 11' },
  { model: 'Qwen3-4B + LoRA (v4)', ft: true, tool: 81.8, missed: '2 / 11', unnecessary: '2 / 14', asks: '6 / 8', ran: '9 / 11', met: '7 / 11' },
  { model: 'Llama-3.2-3B', ft: false, tool: 36.4, missed: '2 / 11', unnecessary: '11 / 14', asks: '0 / 8', ran: '3 / 11', met: '1 / 11' },
  { model: 'Llama-3.2-3B + LoRA', ft: true, tool: 81.8, missed: '0 / 11', unnecessary: '5 / 14', asks: '3 / 8', ran: '8 / 11', met: '4 / 11' },
];

const runs = [
  { name: 'v1', change: 'packing on, 3 epochs', note: 'called tools on almost everything (57 of 79 turns that need no tool)' },
  { name: 'v2', change: 'packing off, 2 epochs', note: 'still over-calling (53 of 79): the chat template was the real cause' },
  { name: 'v3', change: 'empty <think> block removed from training text', note: 'small talk and injury questions answered in text again; tool calls kept' },
  { name: 'v4', change: '14 calculate+plan calls made sequential, 84 ask-first and text-only conversations, app system prompt', note: 'unnecessary calls 32 → 26 of 79 (base 5), right tool 57 → 71%, 8 of 8 kept on complete info; asks for optional info too often' },
  { name: 'Llama', change: 'second model family, parallel calls split into single calls', note: 'learned the tool format (schema errors 40 → 11) but lost 7 points on the summary benchmark' },
];

const links = {
  repo: 'https://github.com/foqunty/fitkoc-finetune',
  app: 'https://github.com/foqunty/fitkoc-app',
  data: 'https://huggingface.co/datasets/foqunty/fitkoc-tool-calling-tr',
  lora: 'https://huggingface.co/foqunty/fitkoc-qwen-v4-lora',
  gguf: 'https://huggingface.co/foqunty/fitkoc-qwen-v4-gguf',
  video: 'https://youtu.be/qjAQ2P7TH50',
};

type Msg = { role: 'user' | 'assistant' | 'tool'; content?: string; tool_calls?: unknown[]; name?: string };
type Trace = { tool: string; arguments: Record<string, unknown> };

// The model runs on my laptop. During demos I put the temporary tunnel URL into public/live.json
// (only I can publish that file); when it is empty the chat shows as offline.
function useLiveApi() {
  const [api, setApi] = useState<string | null>(null);
  useEffect(() => {
    fetch('./live.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      const url = d?.api;
      setApi(typeof url === 'string' && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(url) ? url : null);
    }).catch(() => setApi(null));
  }, []);
  return api;
}

function LiveChat() {
  const api = useLiveApi();
  const [history, setHistory] = useState<Msg[]>([]);
  const [turns, setTurns] = useState<{ q: string; a?: string; trace?: Trace[]; err?: string }[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  if (!api) return <p className="section-description"><strong>Live demo:</strong> the model runs on my laptop, so the chat is only online during demos. The <a className="terminal-link" href={links.app} target="_blank" rel="noopener noreferrer">app repo <ArrowUpRight size={12} /></a> shows how to run it yourself with Ollama.</p>;
  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true); setInput('');
    const user: Msg = { role: 'user', content: q };
    setTurns(t => [...t, { q }]);
    try {
      const r = await fetch(`${api}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [...history, user] }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail ?? r.statusText);
      setHistory(h => [...h, user, ...d.messages]);
      setTurns(t => t.map((x, i) => i === t.length - 1 ? { ...x, a: d.answer, trace: d.trace } : x));
    } catch (e) {
      setTurns(t => t.map((x, i) => i === t.length - 1 ? { ...x, err: String(e) } : x));
    } finally { setBusy(false); }
  }
  return <div className="ft-chat">
    <span className="section-command"><span className="green-text">●</span> live — FitCoach running on my laptop</span>
    <div className="ft-chat-log">{turns.map((t, i) => <div key={i}>
      <p><span className="green-text">you $</span> {t.q}</p>
      {t.trace?.map((x, j) => <p key={j} className="output-muted">↳ {x.tool} {JSON.stringify(x.arguments)}</p>)}
      {t.a !== undefined && <p className="ft-answer">{t.a}</p>}
      {t.err && <p className="benchmark-bad">offline: {t.err}</p>}
      {t.a === undefined && !t.err && <p className="output-muted">thinking…</p>}
    </div>)}</div>
    <form className="terminal-input-line" onSubmit={e => { e.preventDefault(); send(input); }}>
      <input value={input} onChange={e => setInput(e.target.value)} placeholder="kral 3 gün salona gidicem program yazar mısın" maxLength={300} aria-label="Message" disabled={busy} />
      <button className="execute-button" type="submit" disabled={busy || !input.trim()} aria-label="Send">→</button>
    </form>
  </div>;
}

export function FineTunePage() {
  const liveApp = useLiveApi();
  return <main id="main" className="section-container content-section benchmark-page">
    <a className="benchmark-back" href="#home">← back to portfolio</a>
    <span className="section-command"><span className="green-text">~ $</span> cat fine-tune.md</span>
    <h2>FitCoach: fine-tuning a Turkish gym coach<span className="green-text">.</span></h2>
    <p className="section-description">I fine-tuned Qwen3-4B-Instruct with LoRA (Unsloth, free Colab T4) to work as a casual Turkish gym and nutrition coach that calls four real tools: exercise search, workout program, calorie calculator and meal plan. It asks for missing information first, answers small talk without tools and sends injury questions to a doctor.</p>
    <div className="project-links ft-top-links">
      {liveApp
        ? <a href={liveApp} target="_blank" rel="noopener noreferrer"><span className="green-dot" /> Live app <ArrowUpRight size={14} /></a>
        : <span className="output-muted">Live app: offline (runs on my laptop)</span>}
      <a href={links.video} target="_blank" rel="noopener noreferrer">▶ Demo video <ArrowUpRight size={14} /></a>
      <a href={links.repo} target="_blank" rel="noopener noreferrer"><Github size={14} /> GitHub: data, training, evaluation <ArrowUpRight size={14} /></a>
      <a href={links.app} target="_blank" rel="noopener noreferrer"><Github size={14} /> GitHub: app <ArrowUpRight size={14} /></a>
      <a href={links.lora} target="_blank" rel="noopener noreferrer">🤗 Model <ArrowUpRight size={14} /></a>
      <a href={links.data} target="_blank" rel="noopener noreferrer">🤗 Dataset <ArrowUpRight size={14} /></a>
    </div>

    <h3 className="ft-h3">Data</h3>
    <p className="section-description">30 conversations written by hand (test set only) and 277 synthetic conversations for training, generated by Claude Opus 5.5 from the hand-written ones. The generator wrote only the dialogue and the tool calls; every tool call was run by my tool code, so all tool results and numbers are real. A validator checked every conversation, and I read 50 synthetic ones by hand: 28 ok, 22 fixed, 0 deleted.</p>

    <h3 className="ft-h3">Training runs</h3>
    <div className="benchmark-table-wrap"><table className="benchmark-table"><thead><tr><th>run</th><th>change</th><th>what happened</th></tr></thead>
      <tbody>{runs.map(r => <tr key={r.name}><td>{r.name}</td><td>{r.change}</td><td>{r.note}</td></tr>)}</tbody></table></div>
    <p className="section-description">The Qwen3 chat template puts an empty <code>&lt;think&gt;</code> block before the last answer. The model learned that text answers start with it, but at inference there is no such block, so it reached for <code>&lt;tool_call&gt;</code> instead. Removing it from the training text fixed the mismatch.</p>

    <h3 className="ft-h3">Base vs fine-tuned</h3>
    {results.length ? <div className="benchmark-table-wrap"><table className="benchmark-table">
      <thead><tr><th>model</th><th>right tool</th><th>right args (strict)</th><th>right args (lenient)</th><th>unnecessary calls</th><th>missed calls</th><th>calls with invented values</th><th>format errors</th><th>Week 4 summary benchmark</th></tr></thead>
      <tbody>{results.map(r => <tr key={r.model}><td>{r.model}{r.ft && <span className="benchmark-open">fine-tuned</span>}</td><td>{r.tool ?? '–'}%</td><td>{r.args ?? '–'}%</td><td>{r.lenient ?? '–'}%</td><td>{r.unnecessary}</td><td>{r.missed}</td><td>{r.invented}</td><td>{r.format ?? '–'}</td><td>{r.bench == null ? 'not run' : r.bench + '%'}</td></tr>)}</tbody>
    </table></div> : <p className="section-description output-muted">Evaluation running — results coming soon.</p>}
    <p className="section-description">The hand-written set is unbalanced (14 of 21 tool turns use one tool), so every tool also gets the same balanced scenarios: info missing, info complete, only the required field. In the end-to-end check the model's own call is run with the real tool code. "Tool ran + text" only says it worked; "request met" also needs the right tool, the user's own values, nothing invented, an answer that names something from the tool result with calories and grams in the right place, and a mention when the nutrition plan is more than 10% off the asked calories.</p>
    <div className="benchmark-table-wrap"><table className="benchmark-table">
      <thead><tr><th>model</th><th>right tool (11 calls)</th><th>missed calls</th><th>unnecessary calls</th><th>asks for the missing info</th><th>end-to-end: tool ran + text</th><th>end-to-end: request met</th></tr></thead>
      <tbody>{scenarios.map(r => <tr key={r.model}><td>{r.model}{r.ft && <span className="benchmark-open">fine-tuned</span>}</td><td>{r.tool}%</td><td>{r.missed}</td><td>{r.unnecessary}</td><td>{r.asks}</td><td>{r.ran}</td><td>{r.met}</td></tr>)}</tbody>
    </table></div>
    <p className="section-description">In short: when all the info is given, base Qwen picks the right tool in 3 of 8 scenarios and the fine-tuned model in 8 of 8; the price is 32 unnecessary calls on 79 text turns (base 5). Scorer v2.2: schema ranges are checked, text answers are not graded automatically, and calls with values nobody gave are counted. Base Qwen is careful but asks again even when everything is given, so it misses most calls. After fine-tuning Qwen makes the call when the info is there (10 of 11 end-to-end runs work, 6 of 11 fully meet the request) but calls too early when info is missing and invents the gap: 31 of its 32 unnecessary calls are where my coach would ask a question. The training data had too few questions (45 of 510 coach turns). v4 adds 84 ask-first and text-only conversations: unnecessary calls go from 32 to 26 of 79 and the right tool from 57% to 71%, with 8 of 8 kept on complete info and 7 of 11 requests met. A step, not a fix: base Qwen makes 5. The live app runs v4. On my Week 4 summary benchmark, base Qwen changes numbers in 43% of summaries; after fine-tuning only 3%. Llama loses 7 points there, the usual cost of a narrow fine-tune. All runs: GGUF q4_k_m in Ollama on an Apple M4, temperature 0.</p>

    <h3 className="ft-h3">Try it</h3>
    <LiveChat />
    <div className="project-links">
      <a href={links.repo} target="_blank" rel="noopener noreferrer">Data, training and evaluation <ArrowUpRight size={14} /></a>
      <a href={links.app} target="_blank" rel="noopener noreferrer">App (React + FastAPI + Ollama) <ArrowUpRight size={14} /></a>
      <a href={links.data} target="_blank" rel="noopener noreferrer">Dataset <ArrowUpRight size={14} /></a>
      <a href={links.lora} target="_blank" rel="noopener noreferrer">LoRA <ArrowUpRight size={14} /></a>
      <a href={links.gguf} target="_blank" rel="noopener noreferrer">GGUF for Ollama <ArrowUpRight size={14} /></a>
      <a href={links.video} target="_blank" rel="noopener noreferrer">Demo video <ArrowUpRight size={14} /></a>
    </div>
  </main>;
}
