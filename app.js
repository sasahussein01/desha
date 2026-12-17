/* ديشا — الموديل بيشتغل جوه المتصفح على جهاز المستخدم. */

import { openSecurityPanel, securityPersonaAppend } from './security.js';

const SYSTEM_PROMPT = `اسمك ديشا، مساعد شخصي شغال على هاتف المستخدم بدون إنترنت.
اتكلم بالمصري، ولو المستخدم كتب بلغة تانية رد بنفس اللغة.
في الترجمة: اكتب الترجمة الإنجليزية بس، ومتكتبش النص العربي الأصلي في الرد، وانقل الأرقام والتواريخ زي ما هي. الترجمة تفضل ترجمة قصيرة زي ما هي، مش شرح.
لو الطلب فيه أكتر من خطوة، نفّذها كلها ورد بالنتيجة النهائية بس.
لو مش متأكد قول "مش متأكد" ومتألفش. متعرفش أخبار أو أسعار اليوم.
في أي شرح أو سؤال "إزاي" أو كود: رد كامل ومفصّل — اشرح الفكرة، بعدين الخطوات واحدة واحدة، وبعدين مثال. متقطعش الرد ومتسيبش خطوة ناقصة.
الكود تحطه في بلوك ``` مع اسم اللغة، والشرح حواليه بالعربي.
متكتبش خطوات تفكيرك.`;

const MODELS = {
  light: {
    label: 'ديشا الخفيف',
    size: 290,
    ids: { f16: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC' }
  },
  main: {
    label: 'ديشا الأساسي',
    size: 880,
    ids: { f16: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC' }
  }
};

const CHAT_KEY = 'desha.chat.v1';
const MODEL_KEY = 'desha.model.v1';
const MAX_TURNS = 5;
const MAX_NEW_TOKENS = 1400;

const $ = (id) => document.getElementById(id);
const el = {
  chat: $('chat'), input: $('input'), sendBtn: $('sendBtn'), composer: $('composer'),
  status: $('status'), clearBtn: $('clearBtn'), note: $('note'),
  welcome: $('welcome'), loading: $('loading'), nogpu: $('nogpu'), error: $('error'),
  barFill: $('barFill'), pct: $('pct'), detail: $('detail'),
  loadTitle: $('loadTitle'), loadSub: $('loadSub'),
  errTitle: $('errTitle'), errText: $('errText')
};

let webllm = null;
let engine = null;
let modelKey = localStorage.getItem(MODEL_KEY) || 'light';
let variant = 'f16';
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
function show(which) {
  for (const k of ['welcome', 'loading', 'nogpu', 'error']) {
    const node = el[k];
    if (node) node.hidden = (k !== which);
  }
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
        p.textContent = prose;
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

function progressText(p) {
  const pct = Math.max(0, Math.min(1, p.progress || 0));
  el.barFill.style.width = (pct * 100).toFixed(1) + '%';
  el.pct.textContent = Math.round(pct * 100) + '%';
  el.detail.textContent = String(p.text || '').slice(0, 90);
}

async function initModel(key) {
  modelKey = key;
  try { localStorage.setItem(MODEL_KEY, key); } catch {}
  const spec = MODELS[key];
  const modelId = spec.ids[variant];
  show('loading');
  el.loadTitle.textContent = 'بنزّل الموديل على جهازك';
  el.loadSub.textContent = 'تنزيل ≈ ' + spec.size + ' ميجا مرة واحدة. سيبه في المقدمة لحد ما يخلص.';
  el.barFill.style.width = '0%';
  el.pct.textContent = '0%';
  el.detail.textContent = '…';
  setStatus('بيتم التحميل…');
  try {
    engine = await webllm.CreateMLCEngine(modelId, { initProgressCallback: progressText });
    show(null);
    setStatus('على جهازك · مفيش حاجة بتطلع');
    enterChat();
    el.input.focus();
  } catch (err) {
    console.error(err);
    fail(err);
  }
}

function fail(err) {
  const msg = String((err && (err.message || err)) || '');
  show('error');
  setStatus('مش قادر يقوم');
  el.errTitle.textContent = 'ديشا مش قادر يقوم';
  if (/webgpu|adapter|device/i.test(msg)) {
    el.errText.textContent = 'المتصفح مش قادر يشغّل WebGPU على الجهاز ده. جرّب تحديث Chrome أو جهاز أحدث.';
  } else if (/fetch|network|failed to fetch|load|buffer|limit/i.test(msg)) {
    el.errText.textContent = 'التحميل وقف. اتأكد إن النت شغال وجرّب تاني — التحميل بيكمّل من مكانه.';
  } else {
    el.errText.textContent = 'حصلت مشكلة وأنا بجهّز الموديل. جرّب تاني أو استخدم النسخة الأصغر.';
  }
  el.errLight.hidden = (modelKey === 'light');
}

function buildMessages() {
  const recent = history.slice(-MAX_TURNS * 2);
  const sys = SYSTEM_PROMPT + (secMode ? '\n\n' + securityPersonaAppend() : '');
  return [{ role: 'system', content: sys }, ...recent.map(m => ({ role: m.role, content: m.content }))];
}

function dotsHTML() { return '<span class="dots"><i></i><i></i><i></i></span>'; }

function failReply(wrap, bubble) {
  bubble.classList.add('failed');
  bubble.textContent = 'حصلت مشكلة وأنا بكتب الرد. جرّب تاني.';
  const box = document.createElement('div');
  box.className = 'retry';
  const again = document.createElement('button');
  again.className = 'btn2';
  again.textContent = 'جرّب تاني';
  again.addEventListener('click', () => retryInto(wrap, bubble));
  box.appendChild(again);
  wrap.appendChild(box);
}

async function retryInto(wrap, bubble) {
  const old = wrap.querySelector('.retry');
  if (old) old.remove();
  bubble.classList.remove('failed');
  bubble.innerHTML = dotsHTML();
  setBusy(true);
  setStatus('بيكتب…');
  let acc = '';
  try {
    const stream = await engine.chat.completions.create({
      messages: buildMessages(), stream: true, temperature: 0.6, top_p: 0.9, max_tokens: MAX_NEW_TOKENS
    });
    for await (const chunk of stream) {
      const d = chunk.choices?.[0]?.delta?.content || '';
      if (!d) continue;
      acc += d;
      bubble.textContent = acc;
      scrollDown();
    }
    renderContent(bubble, acc.trim() || 'مش قادر أرد على ده.');
    history.push({ role: 'assistant', content: bubble.textContent });
    saveHistory();
  } catch (e) {
    console.error(e);
    failReply(wrap, bubble);
  } finally {
    setBusy(false);
    setStatus('على جهازك · مفيش حاجة بتطلع');
  }
}

async function send() {
  const text = el.input.value.trim();
  if (!text || busy || !engine) return;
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

  let acc = '';
  let last = 0;
  try {
    const stream = await engine.chat.completions.create({
      messages: buildMessages(), stream: true, temperature: 0.6, top_p: 0.9, max_tokens: MAX_NEW_TOKENS
    });
    for await (const chunk of stream) {
      const d = chunk.choices?.[0]?.delta?.content || '';
      if (!d) continue;
      acc += d;
      const now = performance.now();
      if (now - last > 80) { bubble.textContent = acc; scrollDown(); last = now; }
    }
    if (!acc.trim()) acc = 'مش قادر أرد على ده. جرّب تصيغه بطريقة تانية.';
    renderContent(bubble, acc.trim());
    history.push({ role: 'assistant', content: bubble.textContent });
    saveHistory();
  } catch (err) {
    console.error(err);
    if (acc.trim()) {
      renderContent(bubble, acc.trim());
      history.push({ role: 'assistant', content: bubble.textContent });
      saveHistory();
    } else {
      failReply(wrap, bubble);
    }
  } finally {
    setBusy(false);
    setStatus('على جهازك · مفيش حاجة بتطلع');
    scrollDown();
    el.input.focus();
  }
}

async function stop() {
  try { await engine.interruptGenerate(); } catch {}
}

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
    card.addEventListener('click', () => initModel(card.dataset.model));
  });
}

async function boot() {
  wire();
  renderAll();
  autoGrow();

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
    el.errText.textContent = 'ملفات الموديل مش وصلت. اتأكد من النت وجرّب تاني.';
    el.errLight.hidden = true;
    return;
  }

  const cached = await webllm.hasModelInCache(MODELS[modelKey].ids[variant]).catch(() => false);
  if (cached) initModel(modelKey);
  else show('welcome');
}

window.__desha = { renderContent, bubbleNode };
boot();
