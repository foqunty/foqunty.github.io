import { ArrowUpRight } from 'lucide-react';

const repo = 'https://github.com/foqunty/agent-office';
const live = 'https://agent-office-j9v2.onrender.com';

const facts: [string, string][] = [
  ['25', 'specialist agents behind one secretary'],
  ['9', 'model providers, one local (Ollama)'],
  ['315', 'test tasks for routing, measured per model'],
  ['0', 'irreversible actions without your approval'],
];

export function AgentOfficePage() {
  return <main id="main" className="section-container content-section benchmark-page">
    <a className="benchmark-back" href="#home">← back to portfolio</a>
    <span className="section-command"><span className="green-text">~ $</span> office up</span>
    <h2>Agent Office<span className="green-text">.</span></h2>
    <p className="section-description">An office of AI agents that runs on my own computer. I give one sentence to the secretary; it splits the work, sends each part to the right specialist (mail, calendar, WhatsApp, GitHub, files, budget and more), runs independent parts in parallel and merges one answer. Every agent has its own model, tools, MCP servers and skills, and they share a SQLite memory. Sending a mail, deleting or running anything waits for my approval, and text inside mails or web pages is treated as data, never as instructions.</p>
    <video className="agent-office-video" src="./agent-office/demo.mp4" poster="./agent-office/cover.png" controls preload="metadata" playsInline aria-label="Demo: one Turkish sentence goes through the secretary to several agents with real models on synthetic data" />
    <div className="benchmark-table-wrap"><table className="benchmark-table">
      <tbody>{facts.map(([n, label]) => <tr key={label}><td><strong>{n}</strong></td><td>{label}</td></tr>)}</tbody>
    </table></div>
    <p className="section-description">The video is recorded on my Mac with real models on synthetic data (no real mail, names or keys), in real time. The office also works on its own: cron jobs and events such as a new mail start agents without being asked. Every step is traced with its model, tokens, seconds and cost, and a monthly budget switches to free models when it runs out. Which model is best for which job comes from measurement, not guesses: the model guide in the repo lists success rate, latency and cost per task type.</p>
    <div className="project-links">
      <a href={repo} target="_blank" rel="noopener noreferrer">Source code <ArrowUpRight size={14} /></a>
      <a href={live} target="_blank" rel="noopener noreferrer">Live demo (mock models) <ArrowUpRight size={14} /></a>
      <a href={`${repo}/blob/main/docs/MODEL_GUIDE.md`} target="_blank" rel="noopener noreferrer">Model guide <ArrowUpRight size={14} /></a>
    </div>
  </main>;
}
