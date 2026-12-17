/* ديشا — مساعد شخصي عربي. الردود بتيجي من خدمة على النت. */

import { openSecurityPanel, securityPersonaAppend } from './security.js';
import { TOOL_PROMPT, parseToolCall, runTool } from './tools.js';

const SYSTEM_PROMPT = `اسمك ديشا، مساعد شخصي شغال على هاتف المستخدم.
اتكلم بالمصري، ولو المستخدم كتب بلغة تانية رد بنفس اللغة.
في الترجمة: اكتب الترجمة الإنجليزية بس، ومتكتبش النص العربي الأصلي في الرد، وانقل الأرقام والتواريخ زي ما هي. الترجمة تفضل ترجمة قصيرة زي ما هي، مش شرح.
لو الطلب فيه أكتر من خطوة، نفّذها كلها ورد بالنتيجة النهائية بس.
لو مش متأكد قول "مش متأكد" ومتألفش. متعرفش أخبار أو أسعار اليوم.
في أي شرح أو سؤال "إزاي": رد كامل ومفصّل — اشرح الفكرة، بعدين الخطوات واحدة واحدة، وبعدين مثال. متقطعش الرد ومتسيبش خطوة ناقصة.
الكود تحطه في بلوك \`\`\` مع اسم اللغة، والشرح حواليه بالعربي. انت ديشا، والمستخدم هو اللي بيسألك.
متكتبش خطوات تفكيرك.

لو طلب منك أداة أو سكربت أو سكانر أو أي حاجة تتشغّل، التزم بالآتي بالترتيب:
1. اكتب برنامج كامل من أول سطر لآخره، يشتغل لوحده بعد الحفظ.
2. ابدأ بالـimports، وبعدها دالة رئيسية، وبعدها معالجة أخطاء try/except.
3. اقرأ المدخلات من argv بـ argparse، ومتحطش مسارات وهمية زي path/to/file.
4. حط docstring قصير في أول الملف يشرح الأداة.
5. بعد الكود اكتب: طريقة التشغيل بأمر واحد، ومثال تشغيل، وسطر عن حدود الأداة.
ممنوع "باقي الكود" أو "..." أو كود ناقص. لو المساحة ضاقت اختصر الوظائف، متقطعش الكود.`;

const PRIMARY = { url: 'https://api.apiaifree.com/v1/chat/completions', model: null, max: 8000 };
const ALT = { url: 'https://api.llm7.io/v1/chat/completions', model: 'gpt-oss:20b', max: 8000 };

const CHAT_KEY = 'desha.chat.v1';
const MAX_TURNS = 6;

const $ = (id) => document.getElementById(id);
const el = {
  chat: $('chat'), input: $('input'), sendBtn: $('sendBtn'), composer: $('composer'),
  status: $('status'), clearBtn: $('clearBtn'), note: $('note')
};

let busy = false;
let history = loadHistory();
let secMode = false;
try { secMode = localStorage.getItem('desha.secmode.v1') === '1'; } catch {}
document.addEventListener('desha-secmode', (e) => { secMode = !!e.detail; });

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(m => m && m.role && typeof m.content === 'string') : [];
  } catch { return []; }
}
function saveHistory() {
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(history.slice(-40))); } catch {}
}



/* ---------- رسم المحتوى + مربع الكود ---------- */
function codeBlock(code, lang) {
  const wrap = document.createElement('div');
  wrap.className = 'code';
  wrap.setAttribute('dir', 'ltr');
  const head = document.createElement('div');
  head.className = 'codeHead';
  const label = document.createElement('span');
  label.className = 'codeLang';
  label.textContent = lang || 'code';
  const btn = document.createElement('button');
  btn.className = 'codeCopy';
  btn.type = 'button';
  btn.textContent = 'نسخ';
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = code; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    btn.textContent = 'اتنسخ';
    setTimeout(() => { btn.textContent = 'نسخ'; }, 1500);
  });
  head.appendChild(label);
  head.appendChild(btn);
  const pre = document.createElement('pre');
  const c = document.createElement('code');
  c.textContent = code;
  pre.appendChild(c);
  wrap.appendChild(head);
  wrap.appendChild(pre);
  return wrap;
}

function inlineFrag(text) {
  const frag = document.createDocumentFragment();
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  for (const p of parts) {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
      const s = document.createElement('strong');
      s.textContent = p.slice(2, -2);
      frag.appendChild(s);
    } else if (p) {
      frag.appendChild(document.createTextNode(p));
    }
  }
  return frag;
}

function renderProse(container, text) {
  let list = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const h = line.match(/^\s*#{1,6}\s+(.*)$/);
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (h) {
      list = null;
      const d = document.createElement('div');
      d.className = 'md-h';
      d.appendChild(inlineFrag(h[1]));
      container.appendChild(d);
    } else if (li) {
      if (!list) { list = document.createElement('div'); list.className = 'md-li'; container.appendChild(list); }
      const row = document.createElement('div');
      row.className = 'md-row';
      row.appendChild(inlineFrag(li[1]));
      list.appendChild(row);
    } else if (!line.trim()) {
      list = null;
    } else {
      list = null;
      const d = document.createElement('div');
      d.className = 'md-p';
      d.appendChild(inlineFrag(line));
      container.appendChild(d);
    }
  }
}

function renderContent(bubble, text) {
  bubble.textContent = '';
  const parts = String(text).split('```');
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (i % 2 === 0) {
      const prose = seg.replace(/^\n+/, '').replace(/\n+$/, '');
      if (prose) {
        const p = document.createElement('div');
        p.className = 'prose';
        renderProse(p, prose);
        bubble.appendChild(p);
      }
    } else {
      const nl = seg.indexOf('\n');
      let lang = '', code = seg;
      if (nl >= 0) { lang = seg.slice(0, nl).trim(); code = seg.slice(nl + 1); }
      bubble.appendChild(codeBlock(code.replace(/\n+$/, ''), lang));
    }
  }
}

function bubbleNode(role, text) {
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
  const b = document.createElement('div');
  b.className = 'bubble';
  if (role === 'user') b.textContent = text;
  else renderContent(b, text);
  wrap.appendChild(b);
  if (role !== 'user') {
    const tools = document.createElement('div');
    tools.className = 'tools';
    const btn = document.createElement('button');
    btn.className = 'copy';
    btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg><span>نسخ</span>';
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.textContent); }
      catch {
        const ta = document.createElement('textarea');
        ta.value = b.textContent; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch {}
        ta.remove();
      }
      btn.classList.add('done');
      btn.querySelector('span').textContent = 'اتنسخ';
      setTimeout(() => { btn.classList.remove('done'); btn.querySelector('span').textContent = 'نسخ'; }, 1600);
    });
    tools.appendChild(btn);
    wrap.appendChild(tools);
  }
  return { wrap, bubble: b };
}

function scrollDown() {
  el.chat.scrollTop = el.chat.scrollHeight;
  window.scrollTo(0, document.body.scrollHeight);
}

function renderAll() {
  el.chat.innerHTML = '';
  for (const m of history) {
    const { wrap } = bubbleNode(m.role, m.content);
    el.chat.appendChild(wrap);
  }
  if (history.length) el.clearBtn.hidden = false;
  scrollDown();
}

function enterChat() {
  el.composer.hidden = false;
  el.clearBtn.hidden = history.length === 0;
  if (!history.length && !el.chat.querySelector('[data-greeting]')) {
    const { wrap } = bubbleNode('assistant', 'أهلاً 👋 أنا ديشا، الموديل بتاعك على جهازك. اسألني أي حاجة: شرح، خطوات، كود، ترجمة.');
    wrap.dataset.greeting = '1';
    el.chat.appendChild(wrap);
  }
}


function setStatus(t) { el.status.textContent = t; }

function setBusy(on) {
  busy = on;
  el.sendBtn.classList.toggle('stop', on);
  el.sendBtn.querySelector('.ic-send').hidden = on;
  el.sendBtn.querySelector('.ic-stop').hidden = !on;
  el.sendBtn.setAttribute('aria-label', on ? 'إيقاف' : 'إرسال');
}

/* ---------- النداء ---------- */
class NetError extends Error {}

async function callEndpoint(ep, messages, onDelta) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  let res;
  try {
    const body = { messages, stream: true, max_tokens: ep.max, temperature: 0.6 };
    if (ep.model) body.model = ep.model;
    res = await fetch(ep.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal
    });
  } catch (e) {
    clearTimeout(timer);
    throw new NetError('network');
  }
  clearTimeout(timer);

  if (res.status === 429 || res.status === 408 || res.status >= 500) throw new NetError('busy ' + res.status);

  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = (j && j.error && (j.error.message || j.error.code)) || JSON.stringify(j).slice(0, 200);
    } catch {}
    return { refused: true, text: 'السيرفر رفض الطلب' + (detail ? ' — ' + String(detail).slice(0, 180) : '') + '.' };
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('event-stream') && res.body) {
    const reader = res.body.getReader();
    const dec2 = new TextDecoder();
    let buf = '', acc = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec2.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith('data:')) continue;
        const payload = t.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const j = JSON.parse(payload);
          const d = j.choices?.[0]?.delta?.content || '';
          if (d) { acc += d; onDelta(acc); }
        } catch {}
      }
    }
    return { text: acc.trim() };
  }

  const j = await res.json();
  return { text: (j.choices?.[0]?.message?.content || '').trim() };
}

async function serverReply(messages, onDelta, ep) {
  const r = await callEndpoint(ep || PRIMARY, messages, onDelta);
  if (r.refused) return r;
  if (!r.text) throw new NetError('empty');
  return r;
}

function buildMessages() {
  const recent = history.slice(-MAX_TURNS * 2);
  const sys = SYSTEM_PROMPT + '\n\n' + TOOL_PROMPT + (secMode ? '\n\n' + securityPersonaAppend() : '');
  return [{ role: 'system', content: sys }, ...recent.map(m => ({ role: m.role, content: m.content }))];
}

function dotsHTML() { return '<span class="dots"><i></i><i></i><i></i></span>'; }

function failReply(wrap, bubble) {
  bubble.classList.add('failed');
  bubble.textContent = 'مش قادر أوصل دلوقتي — ممكن يكون مشغول أو النت فصل.';
  const box = document.createElement('div');
  box.className = 'retry';
  const again = document.createElement('button');
  again.className = 'btn2';
  again.textContent = 'جرّب تاني';
  again.addEventListener('click', () => retryInto(wrap, bubble, PRIMARY));
  const alt = document.createElement('button');
  alt.className = 'btn2';
  alt.textContent = 'خدمة تانية (بتحتفظ بالرسايل لحد يوم)';
  alt.addEventListener('click', () => retryInto(wrap, bubble, ALT));
  box.appendChild(again);
  box.appendChild(alt);
  wrap.appendChild(box);
}

async function retryInto(wrap, bubble, ep) {
  const old = wrap.querySelector('.retry');
  if (old) old.remove();
  bubble.classList.remove('failed');
  bubble.innerHTML = dotsHTML();
  setBusy(true);
  setStatus('بيكتب…');
  try {
    const r = await serverReply(buildMessages(), (acc) => { bubble.textContent = acc; scrollDown(); }, ep);
    renderContent(bubble, r.text);
    if (r.refused) bubble.classList.add('failed');
    history.push({ role: 'assistant', content: r.text });
    saveHistory();
  } catch (e) {
    failReply(wrap, bubble);
  } finally {
    setBusy(false);
    setStatus('جاهز');
  }
}

function addChip(wrap, label, text) {
  const chip = document.createElement('div');
  chip.className = 'toolchip';
  const n = document.createElement('span');
  n.className = 'tcName';
  n.textContent = 'أداة: ' + label;
  const v = document.createElement('span');
  v.className = 'tcRes';
  const clean = String(text).replace(/\s+/g, ' ').trim();
  v.textContent = clean.length > 90 ? clean.slice(0, 90) + '…' : clean;
  chip.appendChild(n);
  chip.appendChild(v);
  wrap.insertBefore(chip, wrap.firstChild);
}

async function send() {
  const text = el.input.value.trim();
  if (!text || busy) return;
  const greet = el.chat.querySelector('[data-greeting]');
  if (greet) greet.remove();

  el.input.value = '';
  autoGrow();
  history.push({ role: 'user', content: text });
  const u = bubbleNode('user', text);
  el.chat.appendChild(u.wrap);
  saveHistory();
  el.clearBtn.hidden = false;
  scrollDown();

  const { wrap, bubble } = bubbleNode('assistant', '');
  bubble.innerHTML = dotsHTML();
  el.chat.appendChild(wrap);
  scrollDown();
  setBusy(true);
  setStatus('بيكتب…');

  try {
    const msgs = buildMessages();
    let rounds = 0;
    let answered = false;
    while (!answered) {
      const r = await serverReply(msgs, (acc) => {
        bubble.textContent = acc;
        scrollDown();
      });
      if (r.refused) {
        renderContent(bubble, r.text);
        bubble.classList.add('failed');
        history.push({ role: 'assistant', content: r.text });
        saveHistory();
        break;
      }
      const call = parseToolCall(r.text);
      if (!call) {
        renderContent(bubble, r.text);
        history.push({ role: 'assistant', content: r.text });
        saveHistory();
        break;
      }
      if (call.error) {
        if (rounds >= 1) {
          renderContent(bubble, r.text);
          history.push({ role: 'assistant', content: r.text });
          saveHistory();
          break;
        }
        msgs.push({ role: 'assistant', content: r.text });
        msgs.push({ role: 'user', content: 'البلوك مش مظبوط. لو محتاج أداة اكتب بلوك ```tool فيه JSON صالح لوحده، أو جاوب على طول من غير أداة.' });
        bubble.innerHTML = dotsHTML();
        rounds++;
        continue;
      }
      if (rounds >= 2) {
        renderContent(bubble, r.text);
        history.push({ role: 'assistant', content: r.text });
        saveHistory();
        break;
      }
      const res = await runTool(call.name, call.args);
      addChip(wrap, res.label || call.name, res.text);
      msgs.push({ role: 'assistant', content: r.text });
      msgs.push({
        role: 'user',
        content: 'نتيجة الأداة ' + call.name + ': ' + res.text + '\nاكتب الرد النهائي للمستخدم بالعربي على أساس النتيجة دي، ومتذكرش اسم الأداة ولا الشكل التقني.'
      });
      bubble.innerHTML = dotsHTML();
      rounds++;
      scrollDown();
    }
  } catch (e) {
    console.error(e);
    failReply(wrap, bubble);
  } finally {
    setBusy(false);
    setStatus('جاهز');
    el.input.focus();
  }
}

async function stop() {
  // الإيقاف مش متاح في وضع الخدمة، والزر بيرجع يبعت
}

function autoGrow() {
  el.input.style.height = 'auto';
  el.input.style.height = Math.min(el.input.scrollHeight, 120) + 'px';
}

function wire() {
  el.sendBtn.addEventListener('click', () => { send(); });
  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', (e) => {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !coarse) { e.preventDefault(); send(); }
  });
  el.clearBtn.addEventListener('click', () => {
    if (!confirm('تمسح المحادثة كلها؟')) return;
    history = [];
    saveHistory();
    el.chat.innerHTML = '';
    el.clearBtn.hidden = true;
    const { wrap } = bubbleNode('assistant', 'ابتدينا من جديد. اسألني أي حاجة.');
    wrap.dataset.greeting = '1';
    el.chat.appendChild(wrap);
  });
  $('secBtn').addEventListener('click', () => openSecurityPanel());
}

function boot() {
  wire();
  renderAll();
  autoGrow();
  enterChat();
  el.input.focus();
}

window.__desha = { renderContent, bubbleNode };
boot();
