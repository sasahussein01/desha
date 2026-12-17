/* أدوات الأمان — كل الحساب جوه المتصفح. مفيش أي حاجة بتتبعت لأي مكان. */

const enc = new TextEncoder();
const dec = new TextDecoder();

export function h(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'style') n.setAttribute('style', v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const kid of kids) if (kid) n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  return n;
}

const hex = (b) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
function unhex(s) {
  const c = String(s).replace(/[^0-9a-fA-F]/g, '');
  if (c.length % 2) throw new Error('bad hex');
  const o = new Uint8Array(c.length / 2);
  for (let i = 0; i < o.length; i++) o[i] = parseInt(c.substr(i * 2, 2), 16);
  return o;
}
const b64 = (b) => btoa(String.fromCharCode(...b));
function unb64(s) {
  const t = atob(String(s).replace(/\s+/g, ''));
  const o = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i);
  return o;
}
function b64url(s) {
  let t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return dec.decode(unb64(t));
}
const digest = async (algo, bytes) => new Uint8Array(await crypto.subtle.digest(algo, bytes));

function randInt(max) {
  const a = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let x;
  do { crypto.getRandomValues(a); x = a[0]; } while (x >= limit);
  return x % max;
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { return false; }
}

function card(...kids) { return h('div', { class: 'card' }, ...kids); }
function out() { return h('pre', { class: 'out' }); }

/* ---------- كلمة المرور ---------- */
const POOL = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/'
};

function tabPassword() {
  const o = out();
  const fill = h('div', { class: 'entFill' });
  const label = h('p', { class: 'hint' });
  const lenVal = h('b', { text: '20' });
  const len = h('input', { type: 'range', min: '8', max: '64', value: '20', class: 'range' });
  const boxes = {};
  const row = h('div', { class: 'row' });
  for (const [k, t] of [['lower', 'حروف صغيرة'], ['upper', 'حروف كبيرة'], ['digits', 'أرقام'], ['symbols', 'رموز']]) {
    const cb = h('input', { type: 'checkbox' });
    cb.checked = k !== 'symbols';
    boxes[k] = cb;
    row.appendChild(h('label', { class: 'check' }, cb, h('span', { text: t })));
  }

  function build() {
    let chars = '';
    for (const [k, cb] of Object.entries(boxes)) if (cb.checked) chars += POOL[k];
    if (!chars) { o.textContent = 'اختار نوع واحد على الأقل.'; fill.style.width = '0%'; label.textContent = ''; return; }
    const n = Number(len.value);
    let pw = '';
    for (let i = 0; i < n; i++) pw += chars[randInt(chars.length)];
    o.textContent = pw;
    const bits = Math.round(n * Math.log2(chars.length));
    fill.style.width = Math.min(100, (bits / 128) * 100) + '%';
    fill.style.background = bits >= 70 ? '#5fbf7a' : bits >= 45 ? '#f2b544' : '#e05a5a';
    const word = bits >= 100 ? 'قوي جدًا' : bits >= 70 ? 'قوي' : bits >= 45 ? 'متوسط' : 'ضعيف';
    label.textContent = word + ' · ' + bits + ' بت من العشوائية — يعني تخمين كامل محتاج 2^' + bits + ' محاولة';
  }

  len.addEventListener('input', () => { lenVal.textContent = len.value; build(); });
  for (const cb of Object.values(boxes)) cb.addEventListener('change', build);

  const c = card(
    h('h3', { text: 'مولّد كلمات المرور' }),
    h('p', { class: 'hint', text: 'الطول: ' + len.value }),
    len,
    row,
    h('div', { class: 'row', style: 'margin-top:10px' },
      h('button', { class: 'btn', text: 'ولّد', onclick: build }),
      h('button', { class: 'btn2', text: 'انسخ', onclick: () => copyText(o.textContent) })),
    o,
    h('div', { class: 'ent' }, fill),
    label,
    h('p', { class: 'hint', text: 'العشوائية من crypto.getRandomValues — مش Math.random. البت كل ما زاد، التخمين بقى أبطأ بأسّية.' })
  );
  lenVal.textContent = len.value;
  build();
  return c;
}

/* ---------- هاش النص ---------- */
function tabHash() {
  const input = h('textarea', { placeholder: 'اكتب النص هنا…' });
  const o = out();
  const sel = h('select', {},
    h('option', { value: 'SHA-256', text: 'SHA-256' }),
    h('option', { value: 'SHA-1', text: 'SHA-1' }),
    h('option', { value: 'SHA-512', text: 'SHA-512' }));
  async function run() {
    if (!input.value) { o.textContent = ''; return; }
    const d = await digest(sel.value, enc.encode(input.value));
    o.textContent = 'hex\n' + hex(d) + '\n\nbase64\n' + b64(d);
  }
  input.addEventListener('input', run);
  sel.addEventListener('change', run);
  return card(
    h('h3', { text: 'هاش النص' }),
    h('label', { class: 'field' }, h('span', { text: 'النص' }), input),
    h('label', { class: 'field' }, h('span', { text: 'الخوارزمية' }), sel),
    o,
    h('p', { class: 'hint', text: 'الهاش اتجاه واحد: من النص للبصمة، ومستحيل ترجع النص. بيتحسب بـ WebCrypto جوه المتصفح.' })
  );
}

/* ---------- ترميز ---------- */
function tabEncoding() {
  const input = h('textarea', { placeholder: 'النص أو القيمة…' });
  const o = out();
  const err = h('p', { class: 'hint warn' });
  const ops = {
    'base64 تشفير': (t) => b64(enc.encode(t)),
    'base64 فك': (t) => dec.decode(unb64(t)),
    'hex تشفير': (t) => hex(enc.encode(t)),
    'hex فك': (t) => dec.decode(unhex(t)),
    'URL تشفير': (t) => encodeURIComponent(t),
    'URL فك': (t) => decodeURIComponent(t)
  };
  const row = h('div', { class: 'row' });
  for (const [t, fn] of Object.entries(ops)) {
    row.appendChild(h('button', {
      class: 'btn2', text: t,
      onclick: () => {
        err.textContent = '';
        try { o.textContent = fn(input.value); }
        catch { o.textContent = ''; err.textContent = 'المدخل مش صالح للفك — اتأكد إنه متشفّر بالطريقة الصح.'; }
      }
    }));
  }
  return card(
    h('h3', { text: 'ترميز وفك' }),
    h('label', { class: 'field' }, h('span', { text: 'المدخل' }), input),
    row, err, o,
    h('p', { class: 'hint', text: 'الترميز مش تشفير — أي حد يفك base64. للنقل، مش للسرية.' })
  );
}

/* ---------- JWT ---------- */
function tabJwt() {
  const input = h('textarea', { placeholder: 'eyJhbGciOiJIUzI1NiIs…' });
  const head = out();
  const body = out();
  const err = h('p', { class: 'hint warn' });
  function run() {
    head.textContent = ''; body.textContent = ''; err.textContent = '';
    const raw = input.value.trim();
    if (!raw) return;
    const p = raw.split('.');
    if (p.length < 2) { err.textContent = 'ده مش JWT — لازم ٣ أجزاء مفصولة بنقطة.'; return; }
    try { head.textContent = 'header\n' + JSON.stringify(JSON.parse(b64url(p[0])), null, 2); }
    catch { err.textContent = 'الجزء الأول (header) مش JSON صالح.'; }
    try { body.textContent = 'payload\n' + JSON.stringify(JSON.parse(b64url(p[1])), null, 2); }
    catch { err.textContent = 'الجزء التاني (payload) مش JSON صالح.'; }
  }
  input.addEventListener('input', run);
  return card(
    h('h3', { text: 'فك JWT' }),
    input,
    h('p', { class: 'notice', text: 'قراءة بس — التوقيع مش متحقق منه. أي حد يقدر يعدّل المحتوى ويبعت التوكن ده، فمتثقش فيه قبل ما تتحقق من التوقيع على سيرفرك.' }),
    head, body, err,
    h('p', { class: 'hint', text: 'JWT مش مشفّر — base64url مقروء لأي حد شايله. متحطش فيه أسرار.' })
  );
}

/* ---------- XOR وتحويلات ---------- */
function xorBytes(data, k) {
  const kb = enc.encode(k || 'k');
  const res = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) res[i] = data[i] ^ kb[i % kb.length];
  return res;
}

function tabXor() {
  const input = h('textarea', { placeholder: 'النص أو الـhex…' });
  const key = h('input', { type: 'text', value: 'desha', placeholder: 'المفتاح' });
  const o = out();
  const err = h('p', { class: 'hint warn' });
  const tr = {
    'عكس النص': (t) => [...t].reverse().join(''),
    'ROT13': (t) => t.replace(/[a-z]/gi, c => String.fromCharCode((c <= 'Z' ? 90 : 122) >= c.charCodeAt(0) + 13 ? c.charCodeAt(0) + 13 : c.charCodeAt(0) - 13)),
    'حروف كبيرة': (t) => t.toUpperCase(),
    'شيل المسافات': (t) => t.replace(/\s+/g, '')
  };
  const row1 = h('div', { class: 'row' },
    h('button', { class: 'btn', text: 'XOR ← hex', onclick: () => { err.textContent = ''; o.textContent = hex(xorBytes(enc.encode(input.value), key.value)); } }),
    h('button', { class: 'btn2', text: 'hex → XOR فك', onclick: () => {
      err.textContent = '';
      try { o.textContent = dec.decode(xorBytes(unhex(input.value), key.value)); }
      catch { o.textContent = ''; err.textContent = 'المدخل لازم يكون hex صالح.'; }
    } }));
  const row2 = h('div', { class: 'row' });
  for (const [t, fn] of Object.entries(tr)) {
    row2.appendChild(h('button', { class: 'btn2', text: t, onclick: () => { err.textContent = ''; o.textContent = fn(input.value); } }));
  }
  return card(
    h('h3', { text: 'XOR وتحويلات نصية' }),
    h('label', { class: 'field' }, h('span', { text: 'النص / الـhex' }), input),
    h('label', { class: 'field' }, h('span', { text: 'المفتاح' }), key),
    row1, row2, err, o,
    h('p', { class: 'hint', text: 'XOR بمفتاح متكرر ضعيف لوحده — بيتكسر بتحليل التكرار. للتحليل والتجارب، مش لحماية حقيقية.' })
  );
}

/* ---------- فحص ملف ---------- */
function tabFile() {
  const file = h('input', { type: 'file', class: 'fileinput' });
  const o = out();
  const cmp = h('input', { type: 'text', placeholder: 'الصق الهاش هنا للمقارنة', dir: 'ltr' });
  const verdict = h('p', { class: 'hint' });
  let cur = '';

  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    o.textContent = 'بحسب…';
    verdict.textContent = '';
    const buf = new Uint8Array(await f.arrayBuffer());
    cur = hex(await digest('SHA-256', buf));
    o.textContent = f.name + '  (' + Math.round(f.size / 1024) + ' كيلو)\n\nSHA-256\n' + cur;
  });
  cmp.addEventListener('input', () => {
    if (!cur) return;
    const v = cmp.value.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
    if (!v) { verdict.textContent = ''; return; }
    const same = v === cur;
    verdict.textContent = same ? '✓ الهاشين متطابقين — الملف سليم زي ما ناشره.' : '✗ مش متطابقين — الملف اتغيّر أو التحميل ناقص.';
    verdict.className = 'hint ' + (same ? 'good' : 'warn');
  });

  return card(
    h('h3', { text: 'فحص ملف' }),
    file, o,
    h('label', { class: 'field', style: 'margin-top:12px' }, h('span', { text: 'الهاش المتوقع' }), cmp),
    verdict,
    h('p', { class: 'hint', text: 'الملف بيتقرأ جوه المتصفح بس ومش بيترفع لأي مكان. لو الهاش طابق اللي ناشره، يبقى الملف سليم.' })
  );
}

/* ---------- فحص رابط ---------- */
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'is.gd', 'rb.gy', 'ow.ly', 'shorturl.at', 'rebrand.ly', 't.ly', 'tiny.cc'];
const EXEC = ['exe', 'scr', 'bat', 'cmd', 'msi', 'apk', 'jar', 'vbs', 'ps1', 'pif', 'hta', 'lnk', 'com', 'reg'];
const HOMOGLYPH = /[\u0400-\u04FF\u0370-\u03FF]/;
const BRANDS = ['paypal', 'apple', 'google', 'microsoft', 'facebook', 'instagram', 'whatsapp', 'netflix', 'amazon', 'binance', 'vodafone', 'instapay', 'nbe', 'banquemisr'];

function tabLink() {
  const url = h('input', { type: 'text', placeholder: 'https://example.com/login', dir: 'ltr' });
  const shown = h('input', { type: 'text', placeholder: 'النص الظاهر (اختياري)', dir: 'ltr' });
  const res = h('div', { class: 'findings' });

  function check() {
    res.innerHTML = '';
    let raw = url.value.trim();
    if (!raw) return;
    const findings = [];
    const add = (sev, title, detail) => findings.push({ sev, title, detail });

    if (!/^[a-z]+:\/\//i.test(raw)) raw = 'https://' + raw;
    let u;
    try { u = new URL(raw); }
    catch { res.appendChild(h('p', { class: 'hint warn', text: 'الرابط مش مفهوم — اتأكد إنه مكتوب صح.' })); return; }

    const host = u.hostname.toLowerCase();
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');

    if (u.protocol === 'http:') add('warn', 'من غير تشفير (http)', 'أي حاجة بتكتبها على الصفحة دي بتسافر مكشوفة. متدخلش باسورد هنا.');
    if (isIp) add('warn', 'الدومين عنوان IP', 'الروابط الشرعية نادرًا بتستخدم IP مباشر. ده بيخفي مين صاحب السيرفر.');
    if (host.includes('xn--')) add('warn', 'دومين punycode', 'الدومين متكوّد بحروف غريبة. ممكن يكون بيشبه دومين معروف وهو مش هو — ده أشهر أسلوب تصيّد.');
    if (HOMOGLYPH.test(host)) add('warn', 'حروف مش لاتينية في الدومين', 'فيه حروف سيريلية أو يونانية شبه اللاتيني. "аpple.com" بحرف مش لاتيني مش apple.com.');
    if (host.split('.').length >= 5) add('note', 'سلسلة ساب-دومين طويلة', 'دومين متفرّع لسلسلة طويلة — بيتستخدم عشان يخبّي الدومين الحقيقي في آخر الرابط.');
    if (u.port && u.port !== '80' && u.port !== '443') add('warn', 'بورت غير معتاد: ' + u.port, 'المواقع بتشتغل على 443. البورت الغريب ممكن يكون خدمة تانية على نفس الجهاز.');
    if (u.username || u.password || raw.split('?')[0].includes('@')) add('warn', 'علامة @ في الرابط', 'اللي قبل @ بيتقري كاسم مستخدم مش كدومين — الرابط بيودّي على الجزء اللي بعد @. خدعة مشهورة.');
    const ext = (u.pathname.split('.').pop() || '').toLowerCase();
    if (EXEC.includes(ext)) add('warn', 'ملف تنفيذي: .' + ext, 'الرابط بينزّل ملف بيتشغّل على الجهاز. متفتحوش إلا لو متأكد من المصدر.');
    if (SHORTENERS.includes(host.replace(/^www\./, ''))) add('note', 'رابط مختصر', 'المختصرات بتخبّي الوجهة الحقيقية. افتحه في متصفح بيوريك الرابط الكامل قبل ما تدوس.');
    const h2 = host.replace(/^www\./, '');
    const brand = BRANDS.find(b => h2.includes(b));
    const parts = h2.split('.');
    const registrable = parts.slice(-2).join('.');
    if (brand && !registrable.startsWith(brand) && !registrable.includes(brand + '.')) {
      add('warn', 'اسم براند مش في الدومين الأصلي', 'الرابط فيه "' + brand + '" بس الدومين الحقيقي ' + registrable + '. الشركة مش بتستخدم دومين تاني لصفحة الدخول.');
    }
    if ((h2.match(/-/g) || []).length >= 2 && /login|secure|verify|update|account|signin|wallet/.test(h2)) {
      add('warn', 'دومين شبه صفحة دخول', 'شرطات + كلمات زي login/secure في الدومين — نمط متكرر في صفحات تصيّد.');
    }
    const shownRaw = shown.value.trim();
    if (shownRaw) {
      const m = shownRaw.match(/https?:\/\/[^\s]+/);
      if (m) {
        try {
          const su = new URL(m[0]);
          if (su.hostname.toLowerCase() !== host) add('warn', 'النص الظاهر مختلف عن الوجهة', 'مكتوب "' + su.hostname + '" والدومين الحقيقي "' + host + '". ده تصيّد مباشر.');
        } catch {}
      }
    }

    if (!findings.length) {
      res.appendChild(h('div', { class: 'finding good' }, h('b', { text: 'مفيش علامات معروفة' }), h('span', { text: 'الرابط نضيف من ناحية الشكل. ده مش ضمان — الفحص شكلي بس، والحكم النهائي من الدومين نفسه.' })));
    } else {
      const order = { warn: 0, note: 1 };
      findings.sort((a, b) => order[a.sev] - order[b.sev]);
      for (const f of findings) {
        res.appendChild(h('div', { class: 'finding ' + f.sev }, h('b', { text: f.title }), h('span', { text: f.detail })));
      }
    }
    res.appendChild(h('p', { class: 'hint', text: 'الدومين اللي بيتفحص: ' + host + (u.port ? ':' + u.port : '') }));
  }

  url.addEventListener('input', check);
  shown.addEventListener('input', check);
  return card(
    h('h3', { text: 'فحص رابط مشبوه' }),
    h('label', { class: 'field' }, h('span', { text: 'الرابط' }), url),
    h('label', { class: 'field' }, h('span', { text: 'النص الظاهر (لو الرابط جاي في رسالة)' }), shown),
    res,
    h('p', { class: 'hint', text: 'الفحص بيقرا شكل الرابط بس — مش بيفتحه ومش بيبعت طلب لأي سيرفر.' })
  );
}

/* ---------- اللوحة ---------- */
const TABS = [
  ['pass', 'كلمة المرور', tabPassword],
  ['hash', 'هاش', tabHash],
  ['enc', 'ترميز', tabEncoding],
  ['jwt', 'JWT', tabJwt],
  ['xor', 'XOR', tabXor],
  ['file', 'ملف', tabFile],
  ['link', 'رابط', tabLink]
];

let panel = null;
let built = {};

export function openSecurityPanel() {
  if (!panel) {
    const tabsRow = h('div', { class: 'tabs' });
    const bodyBox = h('div', { class: 'secBody' });
    const close = h('button', {
      class: 'iconbtn', 'aria-label': 'رجوع للمحادثة',
      onclick: () => { panel.classList.remove('open'); }
    }, h('span', { class: 'back', text: '→' }));

    const sw = h('button', { class: 'switch', 'aria-label': 'وضع الأمن في المحادثة' });
    let secOn = false;
    try { secOn = localStorage.getItem('desha.secmode.v1') === '1'; } catch {}
    sw.classList.toggle('on', secOn);
    sw.addEventListener('click', () => {
      secOn = !secOn;
      sw.classList.toggle('on', secOn);
      try { localStorage.setItem('desha.secmode.v1', secOn ? '1' : '0'); } catch {}
      document.dispatchEvent(new CustomEvent('desha-secmode', { detail: secOn }));
    });
    const modeStrip = h('div', { class: 'secMode' },
      h('p', { text: 'وضع الأمن في المحادثة: ديشا يجاوب عملي — الميكانيزم، اسم الأداة، الأمر، وإيه اللي تتأكد منه.' }),
      sw);

    const secWarn = h('p', { class: 'secWarn', text: 'الأدوات دي بتشتغل جوه جهازك ومفيش حاجة فيها بتطلع. لكن لو لزقت نفس الباسورد أو التوكن في الشات وانت في وضع السيرفر، يبقى خرج من جهازك.' });

    const panelEl = h('div', { class: 'secpanel', id: 'secpanel' },
      h('header', { class: 'secHead' },
        close,
        h('div', { class: 'secTitle' },
          h('b', { text: 'أدوات الأمان' }),
          h('span', { text: 'كلها بتحصل جوه جهازك' })),
        h('div', { class: 'mark small', text: 'د' })),
      modeStrip,
      secWarn,
      tabsRow,
      bodyBox);

    const btns = {};
    for (const [id, label, fn] of TABS) {
      const b = h('button', { class: 'tab', text: label, onclick: () => pick(id) });
      btns[id] = b;
      tabsRow.appendChild(b);
      btns['_' + id] = fn;
    }

    function pick(id) {
      for (const [tid] of TABS) btns[tid].classList.toggle('on', tid === id);
      bodyBox.innerHTML = '';
      if (!built[id]) built[id] = btns['_' + id]();
      bodyBox.appendChild(built[id]);
      bodyBox.scrollTop = 0;
    }
    panelEl._pick = pick;
    document.body.appendChild(panelEl);
    panel = panelEl;
    pick('pass');
  }
  panel.classList.add('open');
}

export function securityPersonaAppend() {
  return [
    'وضع الأمن: المستخدم بيسأل في حماية بياناته وفحص الأجهزة والروابط. جاوب عملي:',
    'اشرح الميكانيزم الأول في سطر، بعدين اسم الأداة، بعدين الأمر أو الخطوات بالظبط، وبعدين إيه اللي لازم يتأكد منه.',
    'لو السؤال عن تحليل أو فحص أو حماية، ادّي الخطوة العملية. لو الطلب هجوم على حد تاني أو استغلال ثغرة، ارفض في سطر وقول إن ده مش شغلنا هنا.',
    'متخترعش أسماء أدوات أو أوامر. لو مش متأكد من أمر معين قول "مش متأكد".',
    'الأوامر تكتبها زي ما هي بالإنجليزي جوه سطر الكود، والشرح بالعربي.'
  ].join('\n');
}
