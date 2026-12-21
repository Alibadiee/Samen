/**
 * Samen sync relay. Google Apps Script web app that stores the app's files in your Google Drive.
 *
 * Setup (once, about 5 minutes; see docs/SYNC-SETUP.md):
 *   1. Open https://script.google.com, New project, paste this whole file over Code.gs, Save.
 *   2. Choose the "setup" function in the toolbar and press Run. Allow access when Google asks.
 *      The log shows your SYNC CODE. Keep it private.
 *   3. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy.
 *   4. Copy the Web app URL. In Samen on each computer: Settings > Sync > paste URL and sync code.
 *
 * Security: every request must carry the sync code. The script only touches files inside the
 * "Samen" folder it created. Run "rotateCode" to issue a new code; every computer must then pair again.
 */

var FOLDER_NAME = 'Samen';
var MAX_CONTENT_CHARS = 20 * 1024 * 1024;
var PATH_RE = /^(?!.*\.\.)[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+){0,7}$/;

function setup() {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty('FOLDER_ID');
  var folder = null;
  if (folderId) {
    try { folder = DriveApp.getFolderById(folderId); } catch (e) { folder = null; }
  }
  if (!folder) {
    folder = DriveApp.createFolder(FOLDER_NAME);
    props.setProperty('FOLDER_ID', folder.getId());
  }
  if (!props.getProperty('SYNC_CODE')) props.setProperty('SYNC_CODE', newCode_());
  Logger.log('Samen folder: ' + folder.getUrl());
  Logger.log('SYNC CODE: ' + props.getProperty('SYNC_CODE'));
  return props.getProperty('SYNC_CODE');
}

function rotateCode() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SYNC_CODE', newCode_());
  Logger.log('New SYNC CODE: ' + props.getProperty('SYNC_CODE'));
  return props.getProperty('SYNC_CODE');
}

function newCode_() {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var out = '';
  var bytes = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  for (var i = 0; i < 32; i++) out += alphabet.charAt(parseInt(bytes.substr(i * 2, 2), 16) % alphabet.length);
  return out;
}

function doGet() {
  return json_({ ok: true, app: 'samen-relay', hint: 'Use POST.' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return json_(handle_(body));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err), retryable: false });
  }
}

function handle_(body) {
  var props = PropertiesService.getScriptProperties();
  var expected = props.getProperty('SYNC_CODE');
  if (!expected) return { ok: false, error: 'Relay is not set up. Run setup() first.', retryable: false };
  if (!safeEquals_(String(body.code || ''), expected)) return { ok: false, error: 'unauthorized', auth: true };
  var root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));
  switch (body.op) {
    case 'ping':
      return { ok: true, folderName: root.getName(), serverTime: Date.now() };
    case 'list':
      return { ok: true, files: list_(root, String(body.prefix || '')) };
    case 'readMany':
      if (!Array.isArray(body.paths) || body.paths.length > 200) return bad_('paths must be an array of at most 200');
      var out = {};
      for (var i = 0; i < body.paths.length; i++) {
        checkPath_(body.paths[i]);
        var f = findFile_(root, body.paths[i]);
        out[body.paths[i]] = f ? f.getBlob().getDataAsString('UTF-8') : null;
      }
      return { ok: true, contents: out };
    case 'write':
      checkPath_(body.path);
      if (typeof body.content !== 'string' || body.content.length > MAX_CONTENT_CHARS) return bad_('content too large or missing');
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) return { ok: false, error: 'busy', retryable: true };
      try {
        var file = writeFile_(root, body.path, body.content);
        return { ok: true, file: describe_(body.path, file) };
      } finally {
        lock.releaseLock();
      }
    case 'trash':
      checkPath_(body.path);
      var t = findFile_(root, body.path);
      if (t) t.setTrashed(true);
      return { ok: true };
    default:
      return bad_('unknown op');
  }
}

function bad_(msg) {
  return { ok: false, error: msg, retryable: false };
}

function checkPath_(p) {
  if (typeof p !== 'string' || !PATH_RE.test(p)) throw new Error('Invalid path');
}

function safeEquals_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** DriveApp iterators include items in the trash; a trashed file or folder counts as gone. */
function firstLive_(it) {
  while (it.hasNext()) {
    var x = it.next();
    if (!x.isTrashed()) return x;
  }
  return null;
}

function folderFor_(root, parts, create) {
  var folder = root;
  for (var i = 0; i < parts.length; i++) {
    var next = firstLive_(folder.getFoldersByName(parts[i]));
    if (next) folder = next;
    else if (create) folder = folder.createFolder(parts[i]);
    else return null;
  }
  return folder;
}

function findFile_(root, path) {
  var parts = path.split('/');
  var name = parts.pop();
  var folder = folderFor_(root, parts, false);
  if (!folder) return null;
  return firstLive_(folder.getFilesByName(name));
}

function writeFile_(root, path, content) {
  var parts = path.split('/');
  var name = parts.pop();
  var folder = folderFor_(root, parts, true);
  var f = firstLive_(folder.getFilesByName(name));
  if (f) {
    f.setContent(content);
    return f;
  }
  return folder.createFile(name, content, MimeType.PLAIN_TEXT);
}

function describe_(path, file) {
  return { path: path, size: file.getSize(), modified: file.getLastUpdated().getTime() };
}

function list_(root, prefix) {
  if (prefix && !PATH_RE.test(prefix.replace(/\/$/, ''))) throw new Error('Invalid prefix');
  var clean = prefix.replace(/\/$/, '');
  var start = clean ? folderFor_(root, clean.split('/'), false) : root;
  var out = [];
  if (!start) return out;
  walk_(start, clean, out, 0);
  return out;
}

function walk_(folder, base, out, depth) {
  if (depth > 8) return;
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.isTrashed()) continue;
    out.push(describe_(base ? base + '/' + f.getName() : f.getName(), f));
  }
  var subs = folder.getFolders();
  while (subs.hasNext()) {
    var s = subs.next();
    if (s.isTrashed()) continue;
    walk_(s, base ? base + '/' + s.getName() : s.getName(), out, depth + 1);
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
