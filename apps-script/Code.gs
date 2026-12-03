/**
 * Rentis – import facturi utilități din Gmail. DOAR CITIRE (scope gmail.readonly, prin serviciul avansat Gmail API).
 * Setări (Project Settings → Script properties): RENTIS_SECRET = secretul partajat (FACTURI_SECRET din Netlify)
 * Servicii (Services +): Gmail API (v1) cu identificatorul „Gmail”.
 */
var URL_IMPLICIT = 'https://imobiliare-app.netlify.app';
var EXPEDITORI = ['ppcgroup.com', 'ppcenergy.ro', 'engie.ro', 'novapg.ro', 'hidroelectrica.ro', 'premierenergy.ro', 'digi.ro', 'eon-romania.ro', 'eon.ro', 'myline-eon.ro'];
var SUBIECTE_IGNORATE = ['Plati inregistrate', 'Actualizare conditii', 'Bilanțul', 'Bright Friday', 'Contractul tau', 'Transmitere documente contractuale'];
var ZILE_ISTORIC = 40;
var REDIRECTIONARI = []; // implicite; se suprascriu din Rentis (Facturi utilități → Setări import)
var MAX_PE_RULARE = 12;
var MAX_BYTES = 3500000;

function _prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function _url() { return (_prop('RENTIS_URL') || URL_IMPLICIT).replace(/\/$/, ''); }
function _hdr() { return { 'x-rentis-secret': _prop('RENTIS_SECRET') || '' }; }

function verificaLegatura() {
  if (!_prop('RENTIS_SECRET')) throw new Error('Lipsește proprietatea RENTIS_SECRET (Project Settings → Script properties).');
  var r = UrlFetchApp.fetch(_url() + '/.netlify/functions/facturi-ping', { method: 'get', headers: _hdr(), muteHttpExceptions: true });
  Logger.log('HTTP ' + r.getResponseCode() + ' → ' + r.getContentText());
  if (r.getResponseCode() !== 200) throw new Error('Legătura a eșuat: ' + r.getContentText());
}

function _zi(iso, plus) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (plus || 0)));
  return Utilities.formatDate(d, 'UTC', 'yyyy/MM/dd');
}
var _cfgCache = null;
// Setările vin din Rentis (Netlify → Firestore). Dacă nu pot fi citite, rămân valorile din cod.
function _cfg() {
  if (_cfgCache) return _cfgCache;
  var c = { expeditori: EXPEDITORI, redirectionari: REDIRECTIONARI, subiecteIgnorate: SUBIECTE_IGNORATE, zileIstoric: ZILE_ISTORIC };
  try {
    var r = UrlFetchApp.fetch(_url() + '/.netlify/functions/facturi-config', { method: 'get', headers: _hdr(), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      var d = JSON.parse(r.getContentText());
      if (d.expeditori && d.expeditori.length) c = d;
    } else { Logger.log('facturi-config HTTP ' + r.getResponseCode() + ' → folosesc valorile din cod'); }
  } catch (e) { Logger.log('facturi-config: ' + e.message); }
  _cfgCache = c;
  return c;
}

function _interogare(opt) {
  var c = _cfg();
  var de = (c.expeditori || []).concat(c.redirectionari || []).map(function (d) { return 'from:' + d; }).join(' OR ');
  var perioada = 'newer_than:' + (c.zileIstoric || ZILE_ISTORIC) + 'd';
  if (opt && opt.de && opt.pana && _zi(opt.de, 0) && _zi(opt.pana, 1)) {
    perioada = 'after:' + _zi(opt.de, 0) + ' before:' + _zi(opt.pana, 1); // „before" e exclusiv → +1 zi
  }
  // PDF atașat SAU „factur” în subiect (Digi/E.ON trimit doar text + link, fără PDF)
  return '{filename:pdf subject:factura} ' + perioada + ' (' + de + ')';
}
function _ignorat(subiect) {
  var s = (subiect || '').toLowerCase();
  return (_cfg().subiecteIgnorate || []).some(function (x) { return s.indexOf(x.toLowerCase()) >= 0; });
}
function _antet(msg, nume) {
  var h = (msg.payload && msg.payload.headers) || [];
  for (var i = 0; i < h.length; i++) if (h[i].name.toLowerCase() === nume) return h[i].value;
  return '';
}
// Colectează recursiv părțile PDF cu atașament
function _pdfuri(part, out) {
  if (!part) return out;
  if (part.filename && part.body && part.body.attachmentId &&
      (part.mimeType === 'application/pdf' || /\.pdf$/i.test(part.filename))) out.push(part);
  (part.parts || []).forEach(function (p) { _pdfuri(p, out); });
  return out;
}
// base64url (Gmail) → base64 standard
function _b64(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return s;
}

function _dateBase64(data) {
  if (typeof data === 'string') return _b64(data);
  return Utilities.base64Encode(data);
}

// Textul mesajului (text/plain, altfel HTML curățat), pentru facturile trimise fără PDF
function _text(part, tip) {
  if (!part) return '';
  if (part.mimeType === tip && part.body && part.body.data) {
    var d = part.body.data; // serviciul avansat poate da fie șir base64url, fie bytes
    try {
      var bytes = (typeof d === 'string') ? Utilities.base64DecodeWebSafe(d) : d;
      return Utilities.newBlob(bytes).getDataAsString('UTF-8');
    } catch (e) { Logger.log('Nu pot decoda textul: ' + e.message); return ''; }
  }
  var o = '';
  (part.parts || []).forEach(function (p) { o += _text(p, tip); });
  return o;
}
function _corp(msg) {
  var t = _text(msg.payload, 'text/plain');
  if (!t) {
    t = _text(msg.payload, 'text/html').replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  }
  return t.replace(/https?:\/\/\S+/g, '').trim().substring(0, 20000);
}

function _mesajeGmail(q) {
  var toate = [], token = null, pagini = 0;
  do {
    var opt = { q: q, maxResults: 100 };
    if (token) opt.pageToken = token;
    var l = Gmail.Users.Messages.list('me', opt);
    toate = toate.concat(l.messages || []);
    token = l.nextPageToken; pagini++;
  } while (token && pagini < 5);
  return toate;
}

function _ruleaza(limita, opt) {
  opt = opt || {};
  if (!opt.faraPing) verificaLegatura();
  var props = PropertiesService.getScriptProperties();
  var cont = Gmail.Users.getProfile('me').emailAddress;
  var trimise = 0, sarite = 0, erori = 0, pageToken = null;
  var mesaje = _mesajeGmail(_interogare(opt));
  for (var i = 0; i < mesaje.length; i++) {
    var msg = Gmail.Users.Messages.get('me', mesaje[i].id, { format: 'full' });
    var subiect = _antet(msg, 'subject');
    if (_ignorat(subiect)) continue;
    var pdfuri = _pdfuri(msg.payload, []);
    if (!pdfuri.length) { // fără PDF: trimite textul mesajului (Digi, E.ON…)
      var chT = 't_' + msg.id;
      if (props.getProperty(chT)) { sarite++; continue; }
      if (!/factur/i.test(subiect)) continue;
      if (trimise >= limita) { Logger.log('Limită atinsă. Trimise: ' + trimise); return { trimise: trimise, sarite: sarite, erori: erori, ramase: true }; }
      var txt = _corp(msg);
      if (txt.length < 40) continue;
      var rt = UrlFetchApp.fetch(_url() + '/.netlify/functions/facturi-coada', {
        method: 'post', contentType: 'application/json', headers: _hdr(),
        payload: JSON.stringify({ text: 'Subiect: ' + subiect + '\nData mesaj: ' + _antet(msg, 'date') + '\n\n' + txt, subiect: subiect, gmailMessageId: msg.id, contGmail: cont }),
        muteHttpExceptions: true
      });
      if (rt.getResponseCode() === 202 || rt.getResponseCode() === 200) { props.setProperty(chT, new Date().toISOString()); trimise++; }
      else { erori++; Logger.log('Eroare text ' + rt.getResponseCode() + ' pentru ' + subiect); }
      Utilities.sleep(1500);
      continue;
    }
    for (var k = 0; k < pdfuri.length; k++) {
      var part = pdfuri[k];
      var cheie = 'p_' + msg.id + '_' + k;
      if (props.getProperty(cheie)) { sarite++; continue; }
      if (part.body.size > MAX_BYTES) { props.setProperty(cheie, 'prea_mare'); continue; }
      if (trimise >= limita) { Logger.log('Limită atinsă. Trimise: ' + trimise + ', deja trimise: ' + sarite + ', erori: ' + erori); return { trimise: trimise, sarite: sarite, erori: erori, ramase: true }; }
      var att = Gmail.Users.Messages.Attachments.get('me', msg.id, part.body.attachmentId);
      var corp = {
        pdfBase64: _dateBase64(att.data),
        numeFisier: part.filename,
        gmailMessageId: msg.id,
        contGmail: cont,
        contextEmail: subiect + '\n' + (msg.snippet || '')
      };
      var r = UrlFetchApp.fetch(_url() + '/.netlify/functions/facturi-coada', {
        method: 'post', contentType: 'application/json', headers: _hdr(), payload: JSON.stringify(corp), muteHttpExceptions: true
      });
      var cod = r.getResponseCode();
      if (cod === 202 || cod === 200) { props.setProperty(cheie, new Date().toISOString()); trimise++; }
      else { erori++; Logger.log('Eroare ' + cod + ' pentru ' + part.filename + ': ' + r.getContentText().substring(0, 200)); }
      Utilities.sleep(1500);
    }
  }
  Logger.log('Trimise: ' + trimise + ', deja trimise: ' + sarite + ', erori: ' + erori);
  return { trimise: trimise, sarite: sarite, erori: erori, ramase: false };
}

// Apelat din Rentis (butonul „Importă facturi acum"), prin Netlify. Publicat ca Web App.
function doPost(e) {
  var raspuns = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    var b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = _prop('RENTIS_SECRET');
    if (!secret || b.secret !== secret) return raspuns({ ok: false, eroare: 'neautorizat' });
    var r = _ruleaza(Math.min(+b.limita || 15, 25), { de: b.de, pana: b.pana, faraPing: true });
    r.ok = true;
    return raspuns(r);
  } catch (err) {
    return raspuns({ ok: false, eroare: String(err && err.message || err) });
  }
}

function ruleaza() { _ruleaza(MAX_PE_RULARE); }
function ruleazaTest() { _ruleaza(2); }

function instaleazaDeclansator() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'ruleaza') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ruleaza').timeBased().everyDays(1).atHour(7).create();
  Logger.log('Declanșator zilnic creat.');
}

function reseteazaIstoric() {
  var p = PropertiesService.getScriptProperties();
  Object.keys(p.getProperties()).forEach(function (k) { if (k.indexOf('p_') === 0) p.deleteProperty(k); });
  Logger.log('Istoric șters.');
}
