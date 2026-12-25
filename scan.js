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
      .filter((l) => l.length >= 20 && (l.includes('<') || (l.match(/\d/g) || []).length >= 12));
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

  // Recherche tolérante : la séquence « naissance(6) + contrôle + sexe + expiration(6) + contrôle »
  // est cherchée N'IMPORTE OÙ dans chaque ligne, pour résister aux caractères perdus ou en trop.
  function parse(text) {
    const lines = cleanLines(text);
    const found = [];
    lines.forEach((line, i) => {
      const d = toDigits(line);
      for (let p = 0; p + 15 <= d.length; p++) {
        const seg = d.slice(p, p + 15);
        if (!/^\d{7}[A-Z<]\d{7}$/.test(seg)) continue;
        const birth = seg.slice(0, 6), exp = seg.slice(8, 14);
        const birthValid = checkDigit(birth) === seg[6];
        const expiryValid = checkDigit(exp) === seg[14];
        const expiry = parseDate(exp, 'expiry');
        if (!expiry || !parseDate(birth, 'birth')) continue;
        found.push({ i, p, line, expiry, expiryValid, birthValid, birth: parseDate(birth, 'birth') });
      }
    });
    if (!found.length) return null;
    const score = (f) => (f.expiryValid ? 4 : 0) + (f.birthValid ? 2 : 0) + (f.p === 0 || f.p === 13 ? 1 : 0);
    found.sort((a, b) => score(b) - score(a));
    const f = found[0];

    // Format : TD1 (3 lignes de 30, dates en début de ligne 2) ou TD3/TD2 (2 lignes, dates au milieu).
    const above = lines[f.i - 1] || '', below = lines[f.i + 1] || '';
    const td1 = f.p <= 2 && f.line.length <= 34;
    let code = '', nameField = '';
    if (td1) {
      code = above.slice(0, 2);
      nameField = below;
    } else {
      // Ligne 1 du passeport : « P<PAYS NOM<<PRÉNOMS ». Si le « P » a été perdu, on le retrouve.
      const n = f.line.length >= 40 ? 44 : 36;
      const missing = Math.max(0, Math.min(2, n - above.length));
      code = missing ? (n === 44 ? 'P<' : '') : above.slice(0, 2);
      // Le code pays (3 lettres juste avant la date de naissance, ligne 2) figure aussi
      // en tête de la ligne 1 : les noms commencent juste après.
      const toLetters = (x) => x.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/2/g, 'Z');
      const nat = toLetters(f.line.slice(Math.max(0, f.p - 3), f.p));
      const head = toLetters(above.slice(0, 8));
      let at = nat.length === 3 ? head.indexOf(nat) : -1;
      if (at < 0 && nat.length === 3) {
        // Tolère une lettre mal lue dans le code pays.
        for (let k = 0; k <= 5 && at < 0; k++) {
          const diff = [...nat].filter((ch, j) => head[k + j] !== ch).length;
          if (diff <= 1) at = k;
        }
      }
      nameField = at >= 0 ? above.slice(at + 3) : above.slice(Math.max(0, 5 - missing));
    }
    return { format: td1 ? 'TD1' : 'TD3', code, ...names(nameField.replace(/^[^A-Z]*/, '')), expiry: f.expiry, expiryValid: f.expiryValid, birthValid: f.birthValid, birth: f.birth };
  }

  // Type de document d'après le code MRZ.
  function docType(r) {
    const code = r.code.replace(/</g, '');
    if (!code && r.format === 'TD3') return 'passeport';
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
  let bandFound = false; // une bande <<< a-t-elle été repérée lors du dernier scan ?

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
        return w;
      })().catch((e) => { workerPromise = null; throw e; });
    }
    return workerPromise;
  }

  const WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';

  // Photo décodée une seule fois (max 2400 px), puis tournée de `rotate` degrés.
  async function decode(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return c;
  }
  function rotated(src, rotate) {
    if (!rotate) return src;
    const rot = rotate % 180 !== 0;
    const c = document.createElement('canvas');
    c.width = rot ? src.height : src.width; c.height = rot ? src.width : src.height;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }

  // Copie (recadrée et redimensionnée) d'un canvas.
  function crop(src, x, y, w, h, targetW) {
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(src.width - x, Math.round(w)); h = Math.min(src.height - y, Math.round(h));
    const k = targetW ? targetW / w : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
    return c;
  }

  function gray(c) {
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const g = new Float32Array(c.width * c.height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
    return { g, img, ctx };
  }

  // Binarisation adaptative (Sauvola) : supprime les ombres et l'éclairage inégal.
  function binarize(c) {
    const W = c.width, H = c.height;
    const { g, img, ctx } = gray(c);
    const S = new Float64Array((W + 1) * (H + 1)), S2 = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0, row2 = 0;
      for (let x = 0; x < W; x++) {
        const v = g[y * W + x]; row += v; row2 += v * v;
        S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row;
        S2[(y + 1) * (W + 1) + x + 1] = S2[y * (W + 1) + x + 1] + row2;
      }
    }
    const r = Math.max(8, Math.round(Math.min(W, H) / 12));
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const n = (x1 - x0) * (y1 - y0);
        const a = (i, j) => i * (W + 1) + j;
        const sum = S[a(y1, x1)] - S[a(y0, x1)] - S[a(y1, x0)] + S[a(y0, x0)];
        const sum2 = S2[a(y1, x1)] - S2[a(y0, x1)] - S2[a(y1, x0)] + S2[a(y0, x0)];
        const m = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - m * m));
        const v = g[y * W + x] > m * (1 + 0.2 * (sd / 128 - 1)) ? 255 : 0;
        const i = (y * W + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Étape 1 : repérer la bande MRZ (lignes longues pleines de « < »).
  async function locate(worker, full) {
    const k = Math.min(1, 1200 / Math.max(full.width, full.height));
    const small = crop(full, 0, 0, full.width, full.height, Math.round(full.width * k));
    await worker.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '11' });
    const { data } = await worker.recognize(small);
    const lines = (data.lines || []).filter((l) => {
      const t = l.text.replace(/\s+/g, '').toUpperCase();
      return /[<«‹]{2,}|<K|K<|KKKK/.test(t) && t.length >= 12;
    });
    if (!lines.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
    for (const l of lines) {
      x0 = Math.min(x0, l.bbox.x0); y0 = Math.min(y0, l.bbox.y0);
      x1 = Math.max(x1, l.bbox.x1); y1 = Math.max(y1, l.bbox.y1);
    }
    const lineH = (y1 - y0) / lines.length;
    // Marges larges : les lignes MRZ voisines ont pu être manquées.
    return {
      x: (x0 - (x1 - x0) * 0.08) / k,
      y: (y0 - lineH * 1.6) / k,
      w: ((x1 - x0) * 1.16) / k,
      h: (y1 - y0 + lineH * 3.2) / k,
    };
  }

  // Étape 2 : lecture de la zone repérée, zoomée et nettoyée.
  async function readZone(worker, full, z) {
    await worker.setParameters({ tessedit_char_whitelist: WHITELIST, tessedit_pageseg_mode: '6' });
    let best = null;
    for (const clean of [false, true]) {
      const c = crop(full, z.x, z.y, z.w, z.h, Math.min(1400, Math.max(z.w, 900) * 2));
      if (clean) binarize(c);
      const { data } = await worker.recognize(c);
      const r = MRZ.parse(data.text);
      if (r && r.expiryValid) return r;
      if (r && !best) best = r;
    }
    return best;
  }

  // `cancelled()` est vérifié entre chaque étape pour pouvoir annuler.
  async function scan(file, onStep, cancelled = () => false) {
    bandFound = false;
    const step = (m) => { if (cancelled()) throw new Error('cancelled'); onStep && onStep(m); };
    const worker = await getWorker((m) => onStep && onStep({ phase: 'load', ...m }));
    const photo = await decode(file);
    const rotations = [0, 90, 270, 180];
    let best = null;
    for (let i = 0; i < rotations.length; i++) {
      step({ phase: 'read', attempt: i + 1, total: rotations.length + 1 });
      const full = rotated(photo, rotations[i]);
      const zone = await locate(worker, full);
      if (!zone) continue; // pas de bande dans cette orientation : on tourne
      bandFound = true;
      step({ phase: 'zoom', attempt: i + 1, total: rotations.length + 1 });
      const r = await readZone(worker, full, zone);
      if (r && r.expiryValid) return r;
      if (r && !best) best = r;
      if (best) break;
    }
    if (best) return best;
    // Dernier essai : bas de la photo, sans repérage.
    step({ phase: 'read', attempt: rotations.length + 1, total: rotations.length + 1 });
    return readZone(worker, photo, { x: 0, y: photo.height * 0.45, w: photo.width, h: photo.height * 0.55 });
  }

  return { scan, preload: () => getWorker(), bandFound: () => bandFound };
})();
