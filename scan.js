'use strict';
/*
 * Scan d'un document : lecture de la bande MRZ (2 ou 3 lignes du type
 * « P<FRADUPONT<<YASMINE<<<… ») entièrement SUR LE TÉLÉPHONE.
 * La photo n'est jamais envoyée sur Internet ni enregistrée.
 */

/* ---------- Décodage MRZ (norme OACI 9303) ---------- */

const MRZ = (() => {
  const charValue = (c) => (c === '<' ? 0 : /\d/.test(c) ? +c : c.charCodeAt(0) - 55);
  const checkDigit = (s) => String([...s].reduce((sum, c, i) => sum + charValue(c) * [7, 3, 1][i % 3], 0) % 10);

  // Confusions fréquentes de l'OCR dans les zones qui ne contiennent que des chiffres.
  const toDigits = (s) => s.replace(/[OQDU]/g, '0').replace(/[IL]/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/G/g, '6').replace(/B/g, '8').replace(/T/g, '7');

  function cleanLines(text) {
    return text
      .toUpperCase()
      .replace(/[«‹(\[{]/g, '<')
      .split(/\n+/)
      .map((l) => l.replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, ''))
      // Une ligne MRZ fait 30, 36 ou 44 caractères et contient des « < ».
      .filter((l) => l.length >= 25 && (l.match(/</g) || []).length >= 2);
  }
  const fit = (l, n) => (l.length >= n ? l.slice(0, n) : l + '<'.repeat(n - l.length));

  function parseDate(yymmdd, kind) {
    if (!/^\d{6}$/.test(yymmdd)) return null;
    const yy = +yymmdd.slice(0, 2), mm = +yymmdd.slice(2, 4), dd = +yymmdd.slice(4, 6);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    const nowYY = new Date().getFullYear() % 100;
    // Expiration : en général dans le futur proche ; naissance : dans le passé.
    const century = kind === 'expiry' ? (yy <= nowYY + 30 ? 2000 : 1900) : (yy <= nowYY ? 2000 : 1900);
    return `${century + yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  function names(field) {
    const [surname, given = ''] = field.replace(/<+$/, '').split('<<');
    const clean = (s) => s.replace(/</g, ' ').trim().replace(/\s+/g, ' ');
    return { surname: clean(surname || ''), given: clean(given) };
  }

  // Champ date + chiffre de contrôle, avec correction des confusions lettres/chiffres.
  function dateField(raw, cd, kind) {
    const d = toDigits(raw), c = toDigits(cd);
    return { value: parseDate(d, kind), valid: checkDigit(d) === c };
  }

  function parse(text) {
    const lines = cleanLines(text);
    const results = [];
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i], b = lines[i + 1], c = lines[i + 2];
      // TD1 (cartes : CNI, titre de séjour) : 3 lignes de 30.
      if (b && c && a.length <= 33 && /^[ACI]/.test(a)) {
        const l1 = fit(a, 30), l2 = fit(b, 30), l3 = fit(c, 30);
        const exp = dateField(l2.slice(8, 14), l2[14], 'expiry');
        const birth = dateField(l2.slice(0, 6), l2[6], 'birth');
        results.push({ format: 'TD1', code: l1.slice(0, 2), issuer: l1.slice(2, 5), ...names(l3), expiry: exp.value, expiryValid: exp.valid, birthValid: birth.valid, birth: birth.value });
      }
      // TD3 (passeport, 2 × 44) et TD2 / visa (2 × 36).
      if (b && /^[PVACI]/.test(a) && a.length >= 34) {
        const n = a.length >= 40 || b.length >= 40 ? 44 : 36;
        const l1 = fit(a, n), l2 = fit(b, n);
        const exp = dateField(l2.slice(21, 27), l2[27], 'expiry');
        const birth = dateField(l2.slice(13, 19), l2[19], 'birth');
        results.push({ format: n === 44 ? 'TD3' : 'TD2', code: l1.slice(0, 2), issuer: l1.slice(2, 5), ...names(l1.slice(5)), expiry: exp.value, expiryValid: exp.valid, birthValid: birth.valid, birth: birth.value });
      }
    }
    // On garde le meilleur résultat : date d'expiration lue et contrôlée en priorité.
    const score = (r) => (r.expiry ? 2 : 0) + (r.expiryValid ? 4 : 0) + (r.birthValid ? 1 : 0) + (r.surname ? 1 : 0);
    results.sort((x, y) => score(y) - score(x));
    return results[0] && results[0].expiry ? results[0] : null;
  }

  // Type de document d'après le code MRZ.
  function docType(r) {
    const code = r.code.replace(/</g, '');
    if (code.startsWith('P')) return 'passeport';
    if (code.startsWith('V')) return 'visa';
    // Titres de séjour : codes « IR », « AR », « RP »… selon les pays.
    if (/^(IR|AR|RP|RT|CR)/.test(code)) return 'titre_sejour';
    if (/^(ID|I|IC|C)$/.test(code)) return 'cni';
    return 'titre_sejour';
  }

  return { parse, docType, checkDigit };
})();

/* ---------- Lecture de la photo (OCR local) ---------- */

const Scanner = (() => {
  const BASE = new URL('vendor/tesseract/', document.baseURI).href;
  let workerPromise = null;

  function loadScript(src) {
    return new Promise((ok, ko) => {
      if (window.Tesseract) return ok();
      const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => ko(new Error('script')) });
      document.head.appendChild(s);
    });
  }

  async function getWorker(onProgress) {
    if (!workerPromise) {
      workerPromise = (async () => {
        await loadScript(BASE + 'tesseract.min.js');
        const w = await Tesseract.createWorker('eng', 1, {
          workerPath: BASE + 'worker.min.js',
          corePath: BASE + 'core',
          langPath: BASE + 'lang',
          logger: (m) => onProgress && onProgress(m),
        });
        await w.setParameters({
          tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',
          tessedit_pageseg_mode: '6',
        });
        return w;
      })().catch((e) => { workerPromise = null; throw e; });
    }
    return workerPromise;
  }

  // Image → canvas en niveaux de gris, contraste renforcé, recadrée.
  async function prepare(file, cropTop, rotate) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const maxW = 1800;
    const scale = Math.min(1, maxW / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const rot = rotate % 180 !== 0;
    const full = document.createElement('canvas');
    full.width = rot ? h : w; full.height = rot ? w : h;
    const fctx = full.getContext('2d');
    fctx.translate(full.width / 2, full.height / 2);
    fctx.rotate((rotate * Math.PI) / 180);
    fctx.drawImage(bmp, -w / 2, -h / 2, w, h);
    bmp.close && bmp.close();

    const y0 = Math.round(full.height * cropTop);
    const c = document.createElement('canvas');
    c.width = full.width; c.height = full.height - y0;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(full, 0, y0, c.width, c.height, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const px = img.data;
    let min = 255, max = 0;
    for (let i = 0; i < px.length; i += 4) {
      const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      px[i] = g;
      if (g < min) min = g;
      if (g > max) max = g;
    }
    const range = Math.max(1, max - min);
    for (let i = 0; i < px.length; i += 4) {
      const g = ((px[i] - min) / range) * 255;
      px[i] = px[i + 1] = px[i + 2] = g;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Plusieurs tentatives : bas de la photo (où est la MRZ), puis photo entière, puis tournée.
  async function scan(file, onStep) {
    const worker = await getWorker((m) => onStep && onStep({ phase: 'load', ...m }));
    const attempts = [
      [0.45, 0], [0, 0], [0.45, 180], [0, 90], [0, 270],
    ];
    let best = null;
    for (let i = 0; i < attempts.length; i++) {
      onStep && onStep({ phase: 'read', attempt: i + 1, total: attempts.length });
      const canvas = await prepare(file, ...attempts[i]);
      const { data } = await worker.recognize(canvas);
      const r = MRZ.parse(data.text);
      if (r && r.expiryValid) return r; // lu et vérifié : inutile d'insister
      if (r && !best) best = r;
    }
    return best;
  }

  return { scan, preload: () => getWorker() };
})();
