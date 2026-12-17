#!/usr/bin/env node
/* Memory Ollama uses for the loaded models (for the model-comparison report). Windows only (process list via PowerShell).
     node chatbot/eval/ollama-ram.js --unload-except <model>   unload every other loaded chat model first (keeps embeddings)
     node chatbot/eval/ollama-ram.js --tag api8-3b               print and save eval/ram-<tag>.json
   Reports Ollama's own figure per loaded model (/api/ps "size": weights + KV cache for the context) and the working
   set of the Ollama processes (ollama, llama-server runners). */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const OLLAMA = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const ARGS = process.argv.slice(2);
const arg = (k) => (ARGS.includes(k) ? ARGS[ARGS.indexOf(k) + 1] : null);
const gb = (b) => (b / 1024 ** 3).toFixed(2) + ' GiB';

(async () => {
  const ps = async () => (await (await fetch(`${OLLAMA}/api/ps`)).json()).models || [];
  const keep = arg('--unload-except');
  if (keep) {
    for (const m of await ps()) {
      if (m.name === keep || /embed/i.test(m.name)) continue;
      await fetch(`${OLLAMA}/api/generate`, { method: 'POST', body: JSON.stringify({ model: m.name, keep_alive: 0 }) });
      console.log('unloaded', m.name);
    }
    return;
  }
  const models = (await ps()).map((m) => ({ name: m.name, size: m.size, sizeVram: m.size_vram, context: m.context_length }));
  let procs = [];
  try {
    const out = execSync('powershell -NoProfile -Command "Get-Process ollama,\'ollama app\',llama-server -ErrorAction SilentlyContinue | Select-Object Name,Id,WorkingSet64 | ConvertTo-Json"', { encoding: 'utf8' });
    procs = [].concat(JSON.parse(out || '[]')).map((p) => ({ name: p.Name, id: p.Id, workingSet: p.WorkingSet64 }));
  } catch (e) { /* no PowerShell */ }
  for (const m of models) console.log(`${m.name.padEnd(48)} Ollama size ${gb(m.size)}  (GPU ${gb(m.sizeVram)}, context ${m.context || '?'})`);
  for (const p of procs) console.log(`process ${p.name} ${p.id}: working set ${gb(p.workingSet)}`);
  console.log(`total working set of Ollama processes: ${gb(procs.reduce((a, p) => a + p.workingSet, 0))}`);
  const tag = arg('--tag');
  if (tag) fs.writeFileSync(path.join(__dirname, `ram-${tag}.json`), JSON.stringify({ at: new Date().toISOString(), models, procs }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
