/**
 * Rentis – import facturi utilități din Gmail. DOAR CITIRE (scope gmail.readonly, prin serviciul avansat Gmail API).
 * Setări (Project Settings → Script properties): RENTIS_SECRET = secretul partajat (FACTURI_SECRET din Netlify)
 * Servicii (Services +): Gmail API (v1) cu identificatorul „Gmail”.
 */
var URL_IMPLICIT = 'https://imobiliare-app.netlify.app';
var EXPEDITORI = ['ppcgroup.com', 'ppcenergy.ro', 'engie.ro', 'novapg.ro', 'hidroelectrica.ro', 'premierenergy.ro'];
var SUBIECTE_IGNORATE = ['Plati inregistrate', 'Actualizare conditii', 'Bilanțul', 'Bright Friday', 'Contractul tau', 'Transmitere documente contractuale'];
var ZILE_ISTORIC = 40;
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

function _interogare() {
  var de = EXPEDITORI.map(function (d) { return 'from:' + d; }).join(' OR ');
  return 'has:attachment filename:pdf newer_than:' + ZILE_ISTORIC + 'd (' + de + ')';
}
function _ignorat(subiect) {
  var s = (subiect || '').toLowerCase();
  return SUBIECTE_IGNORATE.some(function (x) { return s.indexOf(x.toLowerCase()) >= 0; });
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

function _ruleaza(limita) {
  verificaLegatura();
  var props = PropertiesService.getScriptProperties();
  var cont = Gmail.Users.getProfile('me').emailAddress;
  var trimise = 0, sarite = 0, erori = 0, pageToken = null;
  var lista = Gmail.Users.Messages.list('me', { q: _interogare(), maxResults: 60 });
  var mesaje = lista.messages || [];
  for (var i = 0; i < mesaje.length; i++) {
    var msg = Gmail.Users.Messages.get('me', mesaje[i].id, { format: 'full' });
    var subiect = _antet(msg, 'subject');
    if (_ignorat(subiect)) continue;
    var pdfuri = _pdfuri(msg.payload, []);
    for (var k = 0; k < pdfuri.length; k++) {
      var part = pdfuri[k];
      var cheie = 'p_' + msg.id + '_' + k;
      if (props.getProperty(cheie)) { sarite++; continue; }
      if (part.body.size > MAX_BYTES) { props.setProperty(cheie, 'prea_mare'); continue; }
      if (trimise >= limita) { Logger.log('Limită atinsă. Trimise: ' + trimise + ', deja trimise: ' + sarite + ', erori: ' + erori); return; }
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
