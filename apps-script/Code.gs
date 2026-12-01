/**
 * Rentis – import facturi utilități din Gmail (DOAR citire).
 * Rulează în contul utilitatioasiu@gmail.com. Trimite PDF-urile facturilor către funcția Netlify a aplicației.
 *
 * Setări (Project Settings → Script properties):
 *   RENTIS_SECRET  = secretul partajat (același cu FACTURI_SECRET din Netlify)
 * Opțional: RENTIS_URL (implicit adresa de mai jos)
 */
var URL_IMPLICIT = 'https://imobiliare-app.netlify.app';
var EXPEDITORI = ['ppcgroup.com', 'ppcenergy.ro', 'engie.ro', 'novapg.ro', 'hidroelectrica.ro', 'premierenergy.ro'];
var SUBIECTE_IGNORATE = ['Plati inregistrate', 'Actualizare conditii', 'Bilanțul', 'Bright Friday', 'Contractul tau', 'Transmitere documente contractuale'];
var ZILE_ISTORIC = 40;       // cât de în urmă caută la fiecare rulare
var MAX_PE_RULARE = 12;      // limită de siguranță (timp de execuție Apps Script ~6 min)
var MAX_BYTES = 3500000;     // sub limita funcției Netlify

function _prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function _url() { return (_prop('RENTIS_URL') || URL_IMPLICIT).replace(/\/$/, ''); }
function _hdr() { return { 'x-rentis-secret': _prop('RENTIS_SECRET') || '' }; }

/** Verifică secretul și legătura cu Netlify. Rulează-l manual prima dată. */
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

function _ruleaza(limita) {
  verificaLegatura();
  var props = PropertiesService.getScriptProperties();
  var trimise = 0, sarite = 0, erori = 0;
  var fire = GmailApp.search(_interogare(), 0, 60);
  outer:
  for (var i = 0; i < fire.length; i++) {
    var mesaje = fire[i].getMessages();
    for (var j = 0; j < mesaje.length; j++) {
      var m = mesaje[j];
      if (_ignorat(m.getSubject())) continue;
      var atas = m.getAttachments({ includeInlineImages: false, includeAttachments: true });
      for (var k = 0; k < atas.length; k++) {
        var a = atas[k], nume = a.getName();
        if (a.getContentType() !== 'application/pdf' && !/\.pdf$/i.test(nume)) continue;
        var cheie = 'p_' + m.getId() + '_' + k;
        if (props.getProperty(cheie)) { sarite++; continue; }
        var bytes = a.getBytes();
        if (bytes.length > MAX_BYTES) { props.setProperty(cheie, 'prea_mare'); continue; }
        if (trimise >= limita) break outer;
        var corp = {
          pdfBase64: Utilities.base64Encode(bytes),
          numeFisier: nume,
          gmailMessageId: m.getId(),
          contGmail: Session.getEffectiveUser().getEmail(),
          contextEmail: (m.getSubject() || '') + '\n' + (m.getPlainBody() || '').substring(0, 1500)
        };
        var r = UrlFetchApp.fetch(_url() + '/.netlify/functions/facturi-primeste-background', {
          method: 'post', contentType: 'application/json', headers: _hdr(), payload: JSON.stringify(corp), muteHttpExceptions: true
        });
        var cod = r.getResponseCode();
        if (cod === 202 || cod === 200) { props.setProperty(cheie, new Date().toISOString()); trimise++; }
        else { erori++; Logger.log('Eroare ' + cod + ' pentru ' + nume); }
        Utilities.sleep(1500);
      }
    }
  }
  Logger.log('Trimise: ' + trimise + ', deja trimise: ' + sarite + ', erori: ' + erori);
}

/** Rularea normală (declanșată zilnic). */
function ruleaza() { _ruleaza(MAX_PE_RULARE); }

/** Test: trimite cel mult 2 facturi. Rulează-l manual după verificaLegatura. */
function ruleazaTest() { _ruleaza(2); }

/** Creează declanșatorul zilnic (07:00–08:00). Rulează-l o singură dată. */
function instaleazaDeclansator() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'ruleaza') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ruleaza').timeBased().everyDays(1).atHour(7).create();
  Logger.log('Declanșator zilnic creat.');
}

/** Dacă vrei să retrimiți totul (de ex. după ce ai completat locurile de consum). */
function reseteazaIstoric() {
  var p = PropertiesService.getScriptProperties();
  Object.keys(p.getProperties()).forEach(function (k) { if (k.indexOf('p_') === 0) p.deleteProperty(k); });
  Logger.log('Istoric șters. Facturile deja salvate nu se dublează (verificare în Netlify).');
}
