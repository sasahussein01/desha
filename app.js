/* ديشا — مساعد شخصي شغال جوه المتصفح. الموديل بيشتغل على جهاز المستخدم. */

import { openSecurityPanel, securityPersonaAppend } from './security.js';

const SYSTEM_PROMPT = `اسمك ديشا، مساعد شخصي شغال على هاتف المستخدم بدون إنترنت.
اتكلم بالمصري، ولو المستخدم كتب بلغة تانية رد بنفس اللغة.
في الترجمة: اكتب الترجمة الإنجليزية بس، ومتكتبش النص العربي الأصلي في الرد، وانقل الأرقام والتواريخ زي ما هي.
لو الطلب فيه أكتر من خطوة، نفّذها كلها ورد بالنتيجة النهائية بس.
لو مش متأكد قول "مش متأكد" ومتألفش. متعرفش أخبار أو أسعار اليوم.
خليك مختصر، ومتكتبش خطوات تفكيرك.`;

const MODELS = {
  main: {
    label: 'ديشا الأساسي',
    size: 880,
    ids: { f16: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC' }
  },
  light: {
    label: 'ديشا الخفيف',
    size: 290,
    ids: { f16: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC' }
  }
};

const CHAT_KEY = 'desha.chat.v1';
const MODEL_KEY = 'desha.model.v1';
const MAX_TURNS = 5;

const $ = (id) => document.getElementById(id);
const el = {
  chat: $('chat'), input: $('input'), sendBtn: $('sendBtn'), composer: $('composer'),
  status: $('status'), clearBtn: $('clearBtn'), note: $('note'), modeBtn: $('modeBtn'),
  welcome: $('welcome'), loading: $('loading'), nogpu: $('nogpu'), error: $('error'),
  barFill: $('barFill'), pct: $('pct'), detail: $('detail'),
  loadTitle: $('loadTitle'), loadSub: $('loadSub'),
  errTitle: $('errTitle'), errText: $('errText')
};

let webllm = null;
let engine = null;
let modelKey = localStorage.getItem(MODEL_KEY) || 'main';
let variant = 'f16';
let busy = false;
let history = loadHistory();
let mode = 'server';
try { mode = localStorage.getItem('desha.mode.v1') || 'server'; } catch {}
const PRIMARY = { url: 'https://api.apiaifree.com/v1/chat/completions', model: null, max: 700 };
const ALT = { url: 'https://api.llm7.io/v1/chat/completions', model: 'gpt-oss:20b', max: 1200 };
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
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(history.slice(-60))); } catch {}
}
function show(which) {
  for (const k of ['welcome', 'loading', 'nogpu', 'error']) el[k].hidden = (k !== which);
  if (!which) for (const k of ['welcome', 'loading', 'nogpu', 'error']) el[k].hidden = true;
}

/* ---------- رسم الرسائل ---------- */
function bubbleNode(role, text) {
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = text;
  wrap.appendChild(b);
  if (role !== 'user') {
    const tools = document.createElement('div');
    tools.className = 'tools';
    const btn = document.createElement('button');
    btn.className = 'copy';
    btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg><span>نسخ</span>';
    btn.addEventListener('click', async () => {
      const txt = b.textContent;
      try {
        await navigator.clipboard.writeText(txt);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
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

/* ---------- الوضع ---------- */
function isLocal() { return mode !== 'server'; }

function applyMode() {
  const local = isLocal();
  el.note.textContent = local
    ? 'الموديل بيشتغل جوه جهازك. مفيش أي رسالة بتتبعت لأي سيرفر.'
    : 'رسائلك بتتبعت لخدمة مجانية على النت عشان تتجاوب. مفيش تسجيل ولا حساب.';
  el.note.classList.toggle('warnline', !local);
  const sn = $('secretsNote');
  if (sn) sn.hidden = local;
  el.modeBtn.textContent = local ? 'على جهازك' : 'سيرفر';
  el.modeBtn.classList.toggle('local', local);
  el.status.textContent = local ? 'على جهازك · مفيش حاجة بتطلع' : 'سيرفر · الرد من برة';
}

function chooseMode(m) {
  if (m === 'server') {
    mode = 'server';
    try { localStorage.setItem('desha.mode.v1', 'server'); } catch {}
    applyMode();
    enterChat();
    show(null);
    el.composer.hidden = false;
    el.input.focus();
    return;
  }
  mode = 'local';
  try { localStorage.setItem('desha.mode.v1', 'local'); } catch {}
  applyMode();
  initModel(m === 'local-light' ? 'light' : 'main');
}

function enterChat() {
  el.clearBtn.hidden = history.length === 0;
  if (!el.chat.querySelector('[data-greeting]') && !history.length) {
    const { wrap } = bubbleNode('assistant', 'أهلاً 👋 أنا ديشا. اكتبلي أي حاجة: ترجمة، تلخيص، رسالة، أو سؤال.');
    wrap.dataset.greeting = '1';
    el.chat.appendChild(wrap);
  }
}

/* ---------- الرد من السيرفر ---------- */
class NetError extends Error {}

async function callEndpoint(ep, messages, onDelta) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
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
    return {
      refused: true,
      text: 'السيرفر رفض الطلب' + (detail ? ' — ' + String(detail).slice(0, 180) : '') + '.\nمش هدوّر على خدمة تانية من ورا ظهرك، ده رده وهو رده.'
    };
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

/* الرد الأساسي: مفيش تبديل تلقائي لخدمة تانية. الفشل في النقل بيرجع للمستخدم يقرر. */
async function serverReply(messages, onDelta, ep) {
  const target = ep || PRIMARY;
  const r = await callEndpoint(target, messages, onDelta);
  if (r.refused) return r;
  if (!r.text) throw new NetError('empty');
  return r;
}

/* ---------- الحالة ---------- */
function setStatus(t) { el.status.textContent = t; }
function setBusy(on) {
  busy = on;
  el.sendBtn.classList.toggle('stop', on);
  el.sendBtn.querySelector('.ic-send').hidden = on;
  el.sendBtn.querySelector('.ic-stop').hidden = !on;
  el.sendBtn.setAttribute('aria-label', on ? 'إيقاف' : 'إرسال');
  el.input.disabled = false;
}

/* ---------- التحميل ---------- */
function progressText(p) {
  const pct = Math.max(0, Math.min(1, p.progress || 0));
  el.barFill.style.width = (pct * 100).toFixed(1) + '%';
  el.pct.textContent = Math.round(pct * 100) + '%';
  el.detail.textContent = String(p.text || '').slice(0, 90);
}

async function initModel(key) {
  modelKey = key;
  localStorage.setItem(MODEL_KEY, key);
  const spec = MODELS[key];
  const modelId = spec.ids[variant];
  show('loading');
  el.loadTitle.textContent = 'بيتم تجهيز ديشا';
  el.loadSub.textContent = `بنزّل الموديل (≈ ${spec.size} ميجا). سيبه في المقدمة لحد ما يخلص.`;
  el.barFill.style.width = '0%';
  el.pct.textContent = '0%';
  el.detail.textContent = '…';
  setStatus('بيتم التحميل…');
  try {
    engine = await webllm.CreateMLCEngine(modelId, {
      initProgressCallback: progressText
    });
    show(null);
    el.composer.hidden = false;
    setStatus('جاهز · شغال على جهازك');
    el.clearBtn.hidden = history.length === 0;
    if (!history.length) {
      const { wrap, bubble } = bubbleNode('assistant', 'أهلاً 👋 أنا ديشا. اكتبلي أي حاجة: ترجمة، تلخيص، رسالة، أو سؤال — وكله بيحصل جوه الموبايل.');
      el.chat.appendChild(wrap);
      el.chat.lastChild.dataset.greeting = '1';
    }
    el.input.focus();
  } catch (err) {
    console.error(err);
    fail(err);
  }
}

function fail(err) {
  const msg = String((err && (err.message || err)) || '');
  show('error');
  setStatus('مش قادر يشتغل');
  el.errTitle.textContent = 'ديشا مش قادر يقوم';
  if (/webgpu|adapter|device/i.test(msg)) {
    el.errText.textContent = 'المتصفح مش قادر يشغّل WebGPU على الجهاز ده. جرّب تحديث Chrome أو استخدام الموديل الخفيف.';
  } else if (/fetch|network|failed to fetch|load/i.test(msg)) {
    el.errText.textContent = 'التحميل وقف. اتأكد إن النت شغال وجرّب تاني — التحميل بيكمّل من مكانه.';
  } else {
    el.errText.textContent = 'حصلت مشكلة وأنا بجهّز الموديل. جرّب الموديل الخفيف أو أعد التحميل.';
  }
  el.errLight.hidden = (modelKey === 'light');
}

/* ---------- الإرسال ---------- */
function buildMessages() {
  const recent = history.slice(-MAX_TURNS * 2);
  const persona = isLocal()
    ? SYSTEM_PROMPT
    : SYSTEM_PROMPT.replace('شغال على هاتف المستخدم بدون إنترنت', 'شغال على هاتف المستخدم من خلال خدمة على النت');
  const modeNote = isLocal() ? '' : '\n\nملاحظة: انت في وضع السيرفر، يعني الردود بتيجي من خدمة على النت. متقولش للمستخدم إنك شغال من غير إنترنت.';
  const sys = persona + modeNote + (secMode ? '\n\n' + securityPersonaAppend() : '');
  return [{ role: 'system', content: sys }, ...recent.map(m => ({ role: m.role, content: m.content }))];
}

function dotsHTML() { return '<span class="dots"><i></i><i></i><i></i></span>'; }

function failReply(wrap, bubble) {
  bubble.classList.add('failed');
  bubble.textContent = 'مش قادر أوصل للسيرفر دلوقتي — ممكن يكون مشغول أو النت فصل.';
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

  const local = document.createElement('button');
  local.className = 'btn2';
  local.textContent = 'الموديل على جهازك';
  local.addEventListener('click', () => { show(null); chooseMode('local-main'); });

  box.appendChild(again);
  box.appendChild(alt);
  box.appendChild(local);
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
    bubble.textContent = r.text;
    history.push({ role: 'assistant', content: r.text });
    saveHistory();
  } catch (e) {
    failReply(wrap, bubble);
  } finally {
    setBusy(false);
    applyMode();
  }
}

async function send() {
  const text = el.input.value.trim();
  if (!text) return;
  if (busy) { stop(); return; }
  if (isLocal() && !engine) return;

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

  if (!isLocal()) {
    try {
      const r = await serverReply(buildMessages(), (acc) => {
        bubble.textContent = acc;
        scrollDown();
      });
      bubble.textContent = r.text;
      if (r.refused) bubble.classList.add('failed');
      history.push({ role: 'assistant', content: r.text });
      saveHistory();
    } catch (e) {
      console.error(e);
      failReply(wrap, bubble);
    } finally {
      setBusy(false);
      applyMode();
      el.input.focus();
    }
    return;
  }

  let acc = '';
  let last = 0;
  try {
    const stream = await engine.chat.completions.create({
      messages: buildMessages(),
      stream: true,
      temperature: 0.6,
      top_p: 0.9,
      max_tokens: 700
    });
    for await (const chunk of stream) {
      const d = chunk.choices?.[0]?.delta?.content || '';
      if (!d) continue;
      acc += d;
      const now = performance.now();
      if (now - last > 60) { bubble.textContent = acc; scrollDown(); last = now; }
    }
    bubble.textContent = acc.trim() || 'مش قادر أرد على ده. جرّب تصيغه بطريقة تانية.';
  } catch (err) {
    console.error(err);
    bubble.textContent = acc.trim() || 'حصلت مشكلة وأنا بكتب الرد. جرّب تاني.';
  } finally {
    setBusy(false);
    applyMode();
    history.push({ role: 'assistant', content: bubble.textContent });
    saveHistory();
    scrollDown();
    el.input.focus();
  }
}

async function stop() {
  try { await engine.interruptGenerate(); } catch {}
}

/* ---------- الإدخال ---------- */
function autoGrow() {
  el.input.style.height = 'auto';
  el.input.style.height = Math.min(el.input.scrollHeight, 120) + 'px';
}

function wire() {
  el.sendBtn.addEventListener('click', () => { busy ? stop() : send(); });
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
  $('retryGpu').addEventListener('click', () => location.reload());
  $('errReload').addEventListener('click', () => location.reload());
  $('errLight').addEventListener('click', () => initModel('light'));
  document.querySelectorAll('.modelCard').forEach(card => {
    card.addEventListener('click', () => chooseMode(card.dataset.mode));
  });
  el.modeBtn.addEventListener('click', () => { show('welcome'); });
  $('nogpuServer').addEventListener('click', () => { show(null); chooseMode('server'); });
}

/* ---------- الإقلاع ---------- */
async function boot() {
  wire();
  renderAll();
  autoGrow();
  applyMode();

  if (!isLocal()) {
    if (history.length) {
      show(null);
      el.composer.hidden = false;
      enterChat();
    } else {
      show('welcome');
    }
    return;
  }

  if (!('gpu' in navigator)) { show('nogpu'); return; }
  let adapter = null;
  try { adapter = await navigator.gpu.requestAdapter(); } catch {}
  if (!adapter) { show('nogpu'); return; }
  variant = adapter.features.has('shader-f16') ? 'f16' : 'f32';

  try {
    webllm = await import('https://esm.run/@mlc-ai/web-llm@0.2.89');
  } catch (err) {
    console.error(err);
    show('error');
    el.errTitle.textContent = 'مش قادر أحمّل ديشا';
    el.errText.textContent = 'ملفات الموديل مش وصلت. اتأكد من النت وجرّب تاني، أو اشتغل على السيرفر.';
    el.errLight.hidden = true;
    return;
  }

  const cached = await webllm.hasModelInCache(MODELS[modelKey].ids[variant]).catch(() => false);
  if (cached) {
    initModel(modelKey);
  } else {
    show('welcome');
  }
}

boot();
