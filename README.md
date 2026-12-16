# ديشا / Desha

مساعد شخصي عربي شغال بالكامل جوه المتصفح. الموديل بيتحمّل مرة واحدة، بيتخزن على الجهاز، وبعد كده كل الردود بتتحسب محليًا على كارت الرسومات (WebGPU) — مفيش سيرفر ومفيش أي رسالة بتطلع من الجهاز.

Arabic-first personal assistant that runs entirely in the browser. The model is downloaded once, cached on the device, and every reply is computed locally with WebGPU. No backend, no API, nothing leaves the device.

## الموديلات

| | الموديل | الحجم | امتى تستخدمه |
|---|---|---|---|
| ديشا الأساسي | `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` | ≈ 880 ميجا | الافتراضي، أحسن عربي |
| ديشا الخفيف | `Qwen2.5-0.5B-Instruct-q4f16_1-MLC` | ≈ 290 ميجا | موبايل ضعيف أو تحميل سريع |

على الأجهزة اللي مفيهاش `shader-f16` بيتحول تلقائيًا لنسخة `q4f32_1` من نفس الموديل.

## التشغيل

الموقع ثابت (static): `index.html` + `styles.css` + `app.js`. أي استضافة ثابتة بتشتغل. محتاج HTTPS عشان WebGPU.

## المتطلبات

- Chrome 121+ على أندرويد 12+ (أو أي متصفح سطح مكتب حديث)
- WebGPU مفعّل (Chrome بيدعمه افتراضيًا)
- نت أول مرة بس، لتحميل الموديل

## الترخيص

كود الواجهة: MIT. الموديل: Qwen2.5 (Apache 2.0).
