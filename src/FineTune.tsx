import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

// Numbers from github.com/foqunty/fitkoc-finetune (results/). Local evaluation with Ollama, GGUF q4_k_m,
// temperature 0, on an Apple M4: tool-call test on the 30 hand-written test conversations (100 assistant turns,
// 21 need a tool) and the Week 4 Turkish summary benchmark (150 questions).
type Row = { model: string; ft: boolean; bench: number | null; tool: number | null; args: number | null; unnecessary: string; missed: string; format: number | null };
export const results: Row[] = [
  { model: 'Qwen3-4B', ft: false, tool: 71.4, args: 0, unnecessary: '4 / 79', missed: '6 / 21', format: 0, bench: 2.0 },
  { model: 'Qwen3-4B + LoRA', ft: true, tool: 57.1, args: 28.6, unnecessary: '32 / 79', missed: '4 / 21', format: 2, bench: 15.3 },
  { model: 'Llama-3.2-3B', ft: false, tool: 4.8, args: 0, unnecessary: '40 / 79', missed: '8 / 21', format: 40, bench: 58.7 },
  { model: 'Llama-3.2-3B + LoRA', ft: true, tool: 52.4, args: 9.5, unnecessary: '27 / 79', missed: '3 / 21', format: 11, bench: 51.3 },
];

const runs = [
  { name: 'v1', change: 'packing on, 3 epochs', note: 'called tools on almost everything (57 of 79 turns that need no tool)' },
  { name: 'v2', change: 'packing off, 2 epochs', note: 'still over-calling (53 of 79): the chat template was the real cause' },
  { name: 'v3', change: 'empty <think> block removed from training text', note: 'small talk and injury questions answered in text again; tool calls kept' },
  { name: 'Llama', change: 'second model family, parallel calls split into single calls', note: 'learned the tool format (schema errors 40 → 11) but lost 7 points on the summary benchmark' },
];

const links = {
  repo: 'https://github.com/foqunty/fitkoc-finetune',
  app: 'https://github.com/foqunty/fitkoc-app',
  data: 'https://huggingface.co/datasets/foqunty/fitkoc-tool-calling-tr',
  lora: 'https://huggingface.co/foqunty/fitkoc-qwen-lora',
  gguf: 'https://huggingface.co/foqunty/fitkoc-qwen-gguf',
  video: '',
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
    <span className="section-command"><span className="green-text">●</span> live — FitKoç running on my laptop</span>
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
  return <main id="main" className="section-container content-section benchmark-page">
    <a className="benchmark-back" href="#home">← back to portfolio</a>
    <span className="section-command"><span className="green-text">~ $</span> cat fine-tune.md</span>
    <h2>FitKoç: fine-tuning a Turkish gym coach<span className="green-text">.</span></h2>
    <p className="section-description">I fine-tuned Qwen3-4B-Instruct with LoRA (Unsloth, free Colab T4) to work as a casual Turkish gym and nutrition coach that calls four real tools: exercise search, workout program, calorie calculator and meal plan. It asks for missing information first, answers small talk without tools and sends injury questions to a doctor.</p>

    <h3 className="ft-h3">Data</h3>
    <p className="section-description">30 conversations written by hand (test set only) and 277 synthetic conversations for training, generated by Claude Opus 5.5 from the hand-written ones. The generator wrote only the dialogue and the tool calls; every tool call was run by my tool code, so all tool results and numbers are real. A validator checked every conversation, and I read 50 synthetic ones by hand: 28 ok, 22 fixed, 0 deleted.</p>

    <h3 className="ft-h3">Training runs</h3>
    <div className="benchmark-table-wrap"><table className="benchmark-table"><thead><tr><th>run</th><th>change</th><th>what happened</th></tr></thead>
      <tbody>{runs.map(r => <tr key={r.name}><td>{r.name}</td><td>{r.change}</td><td>{r.note}</td></tr>)}</tbody></table></div>
    <p className="section-description">The Qwen3 chat template puts an empty <code>&lt;think&gt;</code> block before the last answer. The model learned that text answers start with it, but at inference there is no such block, so it reached for <code>&lt;tool_call&gt;</code> instead. Removing it from the training text fixed the mismatch.</p>

    <h3 className="ft-h3">Base vs fine-tuned</h3>
    {results.length ? <div className="benchmark-table-wrap"><table className="benchmark-table">
      <thead><tr><th>model</th><th>right tool</th><th>right arguments</th><th>unnecessary calls</th><th>missed calls</th><th>format errors</th><th>Week 4 summary benchmark</th></tr></thead>
      <tbody>{results.map(r => <tr key={r.model}><td>{r.model}{r.ft && <span className="benchmark-open">fine-tuned</span>}</td><td>{r.tool ?? '–'}%</td><td>{r.args ?? '–'}%</td><td>{r.unnecessary}</td><td>{r.missed}</td><td>{r.format ?? '–'}</td><td>{r.bench ?? '–'}%</td></tr>)}</tbody>
    </table></div> : <p className="section-description output-muted">Evaluation running — results coming soon.</p>}
    <p className="section-description">Both base models pick tools but never fill the arguments exactly right; after fine-tuning Qwen gets 28.6% of calls exactly right and Llama learns the format. The fine-tuned models call tools too eagerly where my hand-written coach asks one question at a time. On my Week 4 summary benchmark, base Qwen changes numbers in 43% of summaries; after fine-tuning only 3%. Llama loses 7 points there, the usual cost of a narrow fine-tune. All runs: GGUF q4_k_m in Ollama on an Apple M4, temperature 0.</p>

    <h3 className="ft-h3">Demo</h3>
    <figure className="ft-demo"><img src="./finetune/demo.gif" alt="FitKoç app: a calorie question triggers kalori_hesapla, then a dairy-free meal plan triggers beslenme_plani_olustur" loading="lazy" /><figcaption className="output-muted">The app running the fine-tuned Qwen in Ollama on my laptop: calorie calculation, then a dairy-free meal plan from the database.</figcaption></figure>

    <h3 className="ft-h3">Try it</h3>
    <LiveChat />
    <div className="project-links">
      <a href={links.repo} target="_blank" rel="noopener noreferrer">Data, training and evaluation <ArrowUpRight size={14} /></a>
      <a href={links.app} target="_blank" rel="noopener noreferrer">App (React + FastAPI + Ollama) <ArrowUpRight size={14} /></a>
      <a href={links.data} target="_blank" rel="noopener noreferrer">Dataset <ArrowUpRight size={14} /></a>
      <a href={links.lora} target="_blank" rel="noopener noreferrer">LoRA <ArrowUpRight size={14} /></a>
      <a href={links.gguf} target="_blank" rel="noopener noreferrer">GGUF for Ollama <ArrowUpRight size={14} /></a>
      {links.video && <a href={links.video} target="_blank" rel="noopener noreferrer">Demo video <ArrowUpRight size={14} /></a>}
    </div>
  </main>;
}
