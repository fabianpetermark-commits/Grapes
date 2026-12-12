const CODE_LENGTH = 6;
const BROKER_API_VERSION = 19;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TTL_MS = 20 * 60 * 1000;
const STORE_PREFIX = 'ebook_transfer_';
const READER_PAIR_PREFIX = 'ebook_reader_pair_';
const READER_TOKEN_PREFIX = 'ebook_reader_token_';
const READER_BOOKS_PREFIX = 'ebook_reader_books_';
const READER_PERMISSION_PREFIX = 'ebook_reader_permissions_';
const READER_BOOK_CHUNK_MAX_BYTES = 7000;
const READER_PAIRING_TTL_MS = 5 * 60 * 1000;
const READER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const READER_MARKER_TTL_MS = 10 * 60 * 1000;
const DEFAULT_EBOOK_FOLDER_NAME = 'Grapes E-book Library';
const DEFAULT_EBOOK_RETURN_URL = 'https://fabianpetermark-commits.github.io/Grapes/';
const DEFAULT_EBOOK_PARENT_ORIGIN = 'https://fabianpetermark-commits.github.io';
const DEFAULT_EBOOK_READER_URL = 'https://fabianpetermark-commits.github.io/Grapes/ebook-reader.html';

// A separately deployed standalone broker sets these Script Properties.
// Missing properties preserve the existing production Grapes deployment.
function ebookBrokerSetting(name, fallback) {
  const value = typeof PropertiesService !== 'undefined' ? PropertiesService.getScriptProperties().getProperty(name) : '';
  return String(value || fallback).trim();
}
function ebookFolderName() { return ebookBrokerSetting('EBOOK_FOLDER_NAME', DEFAULT_EBOOK_FOLDER_NAME); }
function ebookSettingList(listName, legacyName, fallback) {
  const configured = ebookBrokerSetting(listName, '');
  const legacy = ebookBrokerSetting(legacyName, fallback);
  return [...new Set((configured || legacy).split(/[,\n]/).map(value => value.trim()).filter(Boolean))];
}
function ebookAllowedReturnUrls() {
  return ebookSettingList('EBOOK_ALLOWED_RETURN_URLS', 'EBOOK_ALLOWED_RETURN_URL', DEFAULT_EBOOK_RETURN_URL);
}
function ebookAllowedReaderUrls() {
  return ebookSettingList('EBOOK_ALLOWED_READER_URLS', 'EBOOK_READER_RETURN_URL', DEFAULT_EBOOK_READER_URL);
}
function ebookAllowedReturnUrl() { return ebookAllowedReturnUrls()[0]; }
function ebookAllowedParentOrigin() { return ebookBrokerSetting('EBOOK_ALLOWED_PARENT_ORIGIN', DEFAULT_EBOOK_PARENT_ORIGIN); }
function ebookReaderReturnUrl() { return ebookAllowedReaderUrls()[0]; }
function isAllowedEbookReturnUrl(value) { return ebookAllowedReturnUrls().includes(String(value || '').trim()); }
function isAllowedEbookReaderUrl(value) { return ebookAllowedReaderUrls().includes(String(value || '').trim()); }
function ebookParentOriginForUrl(value) {
  const url = String(value || '').trim();
  if (!isAllowedEbookReturnUrl(url) && !isAllowedEbookReaderUrl(url)) return ebookAllowedParentOrigin();
  try { return new URL(url).origin; } catch (err) { return ebookAllowedParentOrigin(); }
}
function isStandaloneEbookBroker() { return ebookBrokerSetting('EBOOK_STANDALONE_MODE', 'false').toLowerCase() === 'true'; }
const ALLOWED_BOOK_EXTENSIONS = ['epub', 'pdf', 'mobi', 'azw', 'azw3', 'prc', 'txt', 'cbz', 'cbr'];

// Compatibility for older open Grapes tabs. The retired provider is never called.
function doPost(e) {
  const p = (e && e.parameter) || {};
  if (isStandaloneEbookBroker() && !['create-reader-pairing', 'start-reader-pairing', 'approve-reader-pairing'].includes(p.action)) return HtmlService.createHtmlOutput('Unsupported action');
  if (p.action === 'create-reader-pairing') return pairingOutput(createReaderPairingManifestPage(p), p);
  if (p.action === 'start-reader-pairing') return pairingOutput(startReaderPairingPage(p), p);
  if (p.action === 'approve-reader-pairing') return pairingOutput(approveReaderPairingPage(p), p);
  if (p.action !== 'lookup-isbndb') return HtmlService.createHtmlOutput('Unsupported action');
  const nonce = String(p.nonce || '');
  if (!/^[a-f0-9]{48}$/.test(nonce)) return HtmlService.createHtmlOutput('Invalid request');
  const payload = JSON.stringify({ type: 'grapes-isbndb-result', nonce: nonce, status: 'ok', books: [] });
  return HtmlService.createHtmlOutput('<!doctype html><html><body><script>window.top.postMessage(' + payload + ',' + JSON.stringify(ebookAllowedParentOrigin()) + ')</script></body></html>')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doGet(e) {
  const action = String((e && e.parameter && e.parameter.action) || '').toLowerCase();
  const p = (e && e.parameter) || {};
  if (isStandaloneEbookBroker() && !['health', 'create', 'download', 'create-reader-pairing', 'start-reader-pairing', 'reader-pair-status', 'approve-reader-pairing', 'pair-reader', 'reader', 'revoke-reader'].includes(action)) return HtmlService.createHtmlOutput('Unsupported action');
  if (action === 'health') {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, version: BROKER_API_VERSION }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'food-search') return fatSecretFoodSearchPage(p);
  if (action === 'create') return pairingOutput(createTransferPage(p), p);
  if (action === 'download') return resolveTransfer(p);
  if (action === 'create-reader-pairing') return pairingOutput(createReaderPairingPage(p), p);
  if (action === 'start-reader-pairing') return startReaderPairingPage(p);
  if (action === 'reader-pair-status') return pairingOutput(readerPairStatusPage(p), p);
  if (action === 'pair-reader') return pairReader(p);
  if (action === 'reader') return readerLibraryPage(p);
  if (action === 'revoke-reader') return revokeReaderPage(p);
  return HtmlService.createHtmlOutput('<h2>Grapes E-book Transfer</h2><p>Missing action.</p>');
}

function fatSecretFoodSearchPage(p) {
  const nonce = String(p.nonce || '').trim().toLowerCase();
  const kind = String(p.kind || 'name').trim().toLowerCase();
  const value = String(p.value || '').trim().replace(/\s+/g, ' ');
  if (!/^[a-f0-9]{48}$/.test(nonce)) return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'error', message: 'Érvénytelen FatSecret-kérés.' });
  if (kind !== 'name' && kind !== 'barcode') return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'error', message: 'Ismeretlen kereséstípus.' });
  if (kind === 'name' && (value.length < 2 || value.length > 120)) return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'error', message: 'A terméknév legalább 2, legfeljebb 120 karakter legyen.' });
  if (kind === 'barcode' && !/^\d{7,14}$/.test(value)) return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'error', message: 'A vonalkód 7–14 számjegyből állhat.' });
  try {
    const products = searchFatSecretFoods(kind, value);
    return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'ok', products: products });
  } catch (err) {
    const detail = String(err && err.message || err);
    console.error('FatSecret request failed: ' + detail);
    let message = 'A FatSecret kereső most nem érhető el.';
    if (detail.indexOf('Missing FatSecret script properties') >= 0) message = 'A FatSecret Client ID vagy Client Secret hiányzik az Apps Script tulajdonságai közül.';
    else if (detail.indexOf('FatSecret OAuth invalid_client') >= 0) message = 'A FatSecret nem fogadja el a Client ID és Client Secret párost (invalid_client).';
    else if (detail.indexOf('FatSecret OAuth invalid_scope') >= 0) message = 'A FatSecret-fiók nem engedélyezi a szükséges basic jogosultságot (invalid_scope).';
    else if (detail.indexOf('FatSecret OAuth HTTP 403') >= 0 || detail.indexOf('FatSecret OAuth access_denied') >= 0) message = 'A FatSecret blokkolja az Apps Script szerverét; ellenőrizd az alkalmazás IP-korlátozását.';
    else if (detail.indexOf('FatSecret OAuth') >= 0) message = 'A FatSecret OAuth-hitelesítés sikertelen (' + fatSecretSafeOAuthDiagnostic(detail) + ').';
    else if (detail.indexOf('FatSecret API 14') >= 0) message = 'A FatSecret-fiókhoz nincs engedélyezve a termékkereséshez szükséges scope (API 14).';
    else if (detail.indexOf('FatSecret API') >= 0) message = 'A FatSecret API hibát jelzett (' + fatSecretSafeApiDiagnostic(detail) + ').';
    else if (detail.indexOf('FatSecret HTTP') >= 0) message = 'A FatSecret fiók nem engedélyezi ezt a keresési jogosultságot.';
    return fatSecretBridgePage({ type: 'grapes-fatsecret-result', nonce: nonce, status: 'error', message: message });
  }
}

function fatSecretBridgePage(payload) {
  const safePayload = JSON.stringify(payload).replace(/</g, '\\u003c');
  return HtmlService.createHtmlOutput('<!doctype html><html><body><script>window.top.postMessage(' + safePayload + ',' + JSON.stringify(ebookAllowedParentOrigin()) + ');<\/script></body></html>')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function searchFatSecretFoods(kind, value) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'fatsecret_' + kind + '_' + Utilities.base64EncodeWebSafe(value).slice(0, 120);
  const cached = cache.get(cacheKey);
  if (cached) return JSON.parse(cached);
  let response;
  if (fatSecretHasOAuth1Credentials()) {
    response = kind === 'barcode' ? fatSecretOAuth1Barcode(value) : fatSecretOAuth1Search(value);
  } else if (kind === 'barcode') {
    response = fatSecretAuthorizedGet('https://platform.fatsecret.com/rest/food/barcode/find-by-id/v2', { barcode: value, format: 'json' }, 'basic barcode localization', true);
  } else {
    try {
      response = fatSecretAuthorizedGet('https://platform.fatsecret.com/rest/foods/search/v5', { search_expression: value, page_number: 0, max_results: 12, format: 'json' }, 'basic premier localization', true);
    } catch (err) { response = fatSecretBasicSearch(value); }
  }
  const rawFoods = kind === 'barcode' ? [response.food || response] : asFatSecretArray(response.foods && response.foods.food);
  const products = [];
  for (let i = 0; i < rawFoods.length && products.length < 12; i++) {
    const normalized = normalizeFatSecretFood(rawFoods[i], kind === 'barcode' ? value : '');
    if (normalized) products.push(normalized);
  }
  cache.put(cacheKey, JSON.stringify(products), 600);
  return products;
}

function fatSecretHasOAuth1Credentials() {
  const props = PropertiesService.getScriptProperties();
  return !!(String(props.getProperty('FATSECRET_CONSUMER_KEY') || '').trim() && String(props.getProperty('FATSECRET_SHARED_SECRET') || '').trim());
}

function fatSecretOAuth1Search(value) {
  const response = fatSecretOAuth1Request({ method: 'foods.search', search_expression: value, page_number: 0, max_results: 12, format: 'json' });
  const searchResult = response.foods || response.foods_search || {};
  const foods = asFatSecretArray(searchResult.food);
  for (let i = 0; i < foods.length; i++) {
    try {
      const detail = fatSecretOAuth1Request({ method: 'food.get.v4', food_id: foods[i].food_id, format: 'json' });
      foods[i] = detail.food || detail;
    } catch (err) { foods[i] = fatSecretFoodFromDescription(foods[i]); }
  }
  return { foods: { food: foods } };
}

function fatSecretOAuth1Barcode(barcode) {
  const match = fatSecretOAuth1Request({ method: 'food.find_id_for_barcode', barcode: barcode, format: 'json' });
  const rawId = match.food_id && typeof match.food_id === 'object' ? match.food_id.value : match.food_id;
  const foodId = String(rawId || '').trim();
  if (!/^\d+$/.test(foodId)) return { food: null };
  return fatSecretOAuth1Request({ method: 'food.get.v4', food_id: foodId, format: 'json' });
}

function fatSecretOAuth1Request(apiParams) {
  const props = PropertiesService.getScriptProperties();
  const consumerKey = String(props.getProperty('FATSECRET_CONSUMER_KEY') || '').trim();
  const sharedSecret = String(props.getProperty('FATSECRET_SHARED_SECRET') || '').trim();
  if (!consumerKey || !sharedSecret) throw new Error('Missing FatSecret OAuth1 script properties');
  const endpoint = 'https://platform.fatsecret.com/rest/server.api';
  const params = {};
  Object.keys(apiParams).forEach(function (key) { params[key] = String(apiParams[key]); });
  params.oauth_consumer_key = consumerKey;
  params.oauth_nonce = Utilities.getUuid().replace(/-/g, '');
  params.oauth_signature_method = 'HMAC-SHA1';
  params.oauth_timestamp = String(Math.floor(Date.now() / 1000));
  params.oauth_version = '1.0';
  const encoded = Object.keys(params).map(function (key) { return [fatSecretOAuthEncode(key), fatSecretOAuthEncode(params[key])]; });
  encoded.sort(function (left, right) { return left[0] === right[0] ? (left[1] < right[1] ? -1 : left[1] > right[1] ? 1 : 0) : (left[0] < right[0] ? -1 : 1); });
  const normalized = encoded.map(function (pair) { return pair[0] + '=' + pair[1]; }).join('&');
  const baseString = 'POST&' + fatSecretOAuthEncode(endpoint) + '&' + fatSecretOAuthEncode(normalized);
  const signingKey = fatSecretOAuthEncode(sharedSecret) + '&';
  params.oauth_signature = Utilities.base64Encode(Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, baseString, signingKey));
  const response = UrlFetchApp.fetch(endpoint, { method: 'post', contentType: 'application/x-www-form-urlencoded', payload: params, muteHttpExceptions: true });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error('FatSecret HTTP ' + response.getResponseCode());
  return fatSecretParseApiResponse(response.getContentText());
}

function fatSecretOAuthEncode(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, function (character) { return '%' + character.charCodeAt(0).toString(16).toUpperCase(); });
}

function fatSecretBasicSearch(value) {
  const token = fatSecretAccessToken('basic');
  const response = fatSecretPostWithToken('https://platform.fatsecret.com/rest/server.api', {
    method: 'foods.search', search_expression: value, page_number: 0, max_results: 12, format: 'json',
  }, token);
  const searchResult = response.foods || response.foods_search || {};
  const foods = asFatSecretArray(searchResult.food);
  for (let i = 0; i < foods.length; i++) {
    try {
      const detail = fatSecretGetWithToken('https://platform.fatsecret.com/rest/food/v4', { food_id: foods[i].food_id, format: 'json' }, token);
      foods[i] = detail.food || detail;
    } catch (err) { foods[i] = fatSecretFoodFromDescription(foods[i]); }
  }
  return { foods: { food: foods } };
}

function fatSecretPostWithToken(endpoint, params, token) {
  const response = UrlFetchApp.fetch(endpoint, {
    method: 'post', contentType: 'application/x-www-form-urlencoded', payload: params,
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true,
  });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error('FatSecret HTTP ' + response.getResponseCode());
  return fatSecretParseApiResponse(response.getContentText());
}

function fatSecretGetWithToken(endpoint, params, token) {
  const query = [];
  Object.keys(params).forEach(function (key) { query.push(encodeURIComponent(key) + '=' + encodeURIComponent(params[key])); });
  const response = UrlFetchApp.fetch(endpoint + '?' + query.join('&'), { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error('FatSecret HTTP ' + response.getResponseCode());
  return fatSecretParseApiResponse(response.getContentText());
}

function fatSecretParseApiResponse(responseText) {
  const payload = JSON.parse(responseText);
  if (payload && payload.error) {
    const code = String(payload.error.code || payload.error.error_code || 'unknown').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'unknown';
    throw new Error('FatSecret API ' + code);
  }
  return payload;
}

function fatSecretSafeApiDiagnostic(detail) {
  const match = String(detail || '').match(/FatSecret API ([a-z0-9_-]+)/i);
  return match ? match[1] : 'ismeretlen';
}

function fatSecretFoodFromDescription(food) {
  const description = String(food && food.food_description || '');
  const unitMatch = description.match(/Per\s+100\s*(g|ml)\b/i);
  if (!unitMatch) return food;
  const nutrient = function (label) {
    const match = description.match(new RegExp(label + ':\\s*([0-9.]+)', 'i'));
    return match ? match[1] : null;
  };
  food.servings = { serving: {
    metric_serving_unit: unitMatch[1].toLowerCase(), metric_serving_amount: '100',
    calories: nutrient('Calories'), fat: nutrient('Fat'), carbohydrate: nutrient('Carbs'), protein: nutrient('Protein'),
  } };
  return food;
}

function fatSecretAuthorizedGet(endpoint, params, scope, preferHungary) {
  let token;
  try { token = fatSecretAccessToken(scope); }
  catch (err) {
    const reducedScope = scope.replace(/\s*localization\b/, '');
    token = fatSecretAccessToken(reducedScope);
    preferHungary = false;
  }
  const query = [];
  Object.keys(params).forEach(function (key) { query.push(encodeURIComponent(key) + '=' + encodeURIComponent(params[key])); });
  if (preferHungary) { query.push('region=HU'); query.push('language=en'); }
  let response = UrlFetchApp.fetch(endpoint + '?' + query.join('&'), { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (response.getResponseCode() >= 400 && preferHungary) {
    token = fatSecretAccessToken(scope.replace(/\s*localization\b/, ''));
    response = UrlFetchApp.fetch(endpoint + '?' + query.filter(function (part) { return part.indexOf('region=') !== 0 && part.indexOf('language=') !== 0; }).join('&'), { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  }
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error('FatSecret HTTP ' + response.getResponseCode());
  return JSON.parse(response.getContentText());
}

function fatSecretAccessToken(scope) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'fatsecret_token_' + String(scope).replace(/\W+/g, '_');
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const props = PropertiesService.getScriptProperties();
  const clientId = String(props.getProperty('FATSECRET_CLIENT_ID') || '').trim();
  const clientSecret = String(props.getProperty('FATSECRET_CLIENT_SECRET') || '').trim();
  if (!clientId || !clientSecret) throw new Error('Missing FatSecret script properties');
  const response = UrlFetchApp.fetch('https://oauth.fatsecret.com/connect/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(clientId + ':' + clientSecret) },
    payload: { grant_type: 'client_credentials', scope: scope }, muteHttpExceptions: true,
  });
  const responseText = response.getContentText();
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
    let errorCode = '';
    try { errorCode = String(JSON.parse(responseText).error || '').trim(); } catch (err) {}
    if (!/^[a-z0-9_-]{1,80}$/i.test(errorCode)) errorCode = 'HTTP ' + response.getResponseCode();
    throw new Error('FatSecret OAuth ' + errorCode);
  }
  const payload = JSON.parse(responseText);
  if (!payload.access_token) throw new Error('FatSecret access token missing');
  cache.put(cacheKey, payload.access_token, Math.max(60, Math.min(3500, Number(payload.expires_in) - 60 || 3500)));
  return payload.access_token;
}

function fatSecretSafeOAuthDiagnostic(detail) {
  const match = String(detail || '').match(/FatSecret OAuth ([a-z0-9_-]+|HTTP \d{3})/i);
  return match ? match[1] : 'ismeretlen hiba';
}

function asFatSecretArray(value) { return Array.isArray(value) ? value : (value ? [value] : []); }
function fatSecretNumber(value) { const number = Number(value); return isFinite(number) && number >= 0 ? number : null; }

function normalizeFatSecretFood(food, barcode) {
  if (!food || !food.food_id || !food.food_name) return null;
  const servings = asFatSecretArray(food.servings && food.servings.serving);
  let serving = null;
  for (let i = 0; i < servings.length; i++) {
    const unit = String(servings[i].metric_serving_unit || '').toLowerCase();
    if ((unit === 'g' || unit === 'ml') && Number(servings[i].metric_serving_amount) > 0) {
      if (!serving || Number(servings[i].metric_serving_amount) === 100 || servings[i].is_default === '1') serving = servings[i];
      if (Number(servings[i].metric_serving_amount) === 100) break;
    }
  }
  if (!serving) return null;
  const amount = Number(serving.metric_serving_amount);
  const factor = 100 / amount;
  const scaled = function (value) { const number = fatSecretNumber(value); return number === null ? null : Math.round(number * factor * 1000) / 1000; };
  const unit = String(serving.metric_serving_unit || '').toLowerCase() === 'ml' ? 'ml' : 'g';
  const sodiumMg = scaled(serving.sodium);
  return {
    kind: 'product', name: (food.brand_name ? food.brand_name + ' – ' : '') + food.food_name,
    barcode: barcode || '', category: food.food_type === 'Brand' ? 'Márkás élelmiszer' : 'Általános élelmiszer',
    baseUnit: unit, imageUrl: '',
    nutrients: {
      energyKcal: scaled(serving.calories), protein: scaled(serving.protein), carbohydrate: scaled(serving.carbohydrate), fat: scaled(serving.fat),
      fiber: scaled(serving.fiber), sugar: scaled(serving.sugar), saturatedFat: scaled(serving.saturated_fat),
      salt: sodiumMg === null ? null : Math.round(sodiumMg * 2.5 / 1000 * 1000) / 1000,
    },
    source: { type: 'fatsecret', id: String(food.food_id), revision: String(food.last_updated || ''), attribution: 'FatSecret Platform' },
  };
}

// Only code-creation pages can be embedded. Private reader pages retain the
// default frame protection; creation still verifies public sharing or a marker.
function pairingOutput(output, p) {
  if (p.embed === '1') output.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return output;
}

function embeddedCodePage(code, label, singleUse, messageType, nonce, parentOrigin) {
  const bridge = messageType
    ? '<script>(function(){var payload=' + JSON.stringify({ type: messageType, code: code, nonce: nonce, expiresInSeconds: Math.round(TTL_MS / 1000) }) + ';var target=' + JSON.stringify(parentOrigin || ebookAllowedParentOrigin()) + ';function send(){window.top.postMessage(payload,target)}[0,250,750,1500,3000,6000].forEach(function(delay){setTimeout(send,delay)})})();</script>'
    : '';
  return HtmlService.createHtmlOutput('<!doctype html><html lang="hu"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Párosítási kód</title>' +
    '<style>body{margin:0;padding:24px 12px;background:#fff;color:#111;font:16px Arial,sans-serif;text-align:center;overflow-wrap:anywhere}.code{font-size:36px;font-weight:bold;letter-spacing:.12em;margin:24px 0}</style></head><body>' +
    '<p>' + escapeHtml(label) + '</p><div class="code">' + code + '</div><p>A kód 20 percig érvényes' + (singleUse ? ' és egyszer használható' : '') + '.</p>' + bridge + '</body></html>');
}

function readerPairingError(p, title, message) {
  const nonce = String((p && p.nonce) || '').trim().toLowerCase();
  if (p && p.embed === '1' && /^[a-f0-9]{48}$/.test(nonce)) {
    const payload = JSON.stringify({ type: 'grapes-reader-pairing-error', nonce: nonce, message: message });
    return HtmlService.createHtmlOutput('<!doctype html><html><body><p>' + escapeHtml(message) + '</p><script>(function(){var payload=' + payload + ';var target=' + JSON.stringify(ebookParentOriginForUrl(p && p.returnUrl)) + ';function send(){window.top.postMessage(payload,target)}[0,300,1000].forEach(function(delay){setTimeout(send,delay)})})();<\/script></body></html>');
  }
  return readerMessagePage(title, message);
}

function normalizeReaderBookRows(raw) {
  let rows;
  try { rows = JSON.parse(String(raw || '[]')); }
  catch (err) { throw new Error('A könyvlista nem olvasható.'); }
  if (!Array.isArray(rows) || rows.length > 2000) throw new Error('A könyvlista mérete érvénytelen.');
  const result = [];
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const id = String(row[0] || '').trim();
    const name = String(row[1] || '').trim().slice(0, 240);
    const size = Math.max(0, Number(row[2]) || 0);
    const updatedAt = Math.max(0, Number(row[3]) || 0);
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id) || !isAllowedBook(name) || seen[id]) continue;
    seen[id] = true;
    result.push([id, name, size, updatedAt]);
  }
  return result;
}

function writeReaderBookChunks(props, ownerKey, books) {
  const raw = JSON.stringify(books);
  const chunks = splitReaderBookPayload(raw);
  for (let i = 0; i < chunks.length; i++) props.setProperty(READER_BOOKS_PREFIX + ownerKey + '_' + i, chunks[i]);
  return chunks.length;
}

function splitReaderBookPayload(raw) {
  const chunks = [];
  let offset = 0;
  while (offset < raw.length) {
    let low = offset + 1;
    let high = raw.length;
    let end = low;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (readerUtf8ByteLength(raw.slice(offset, middle)) <= READER_BOOK_CHUNK_MAX_BYTES) {
        end = middle;
        low = middle + 1;
      } else high = middle - 1;
    }
    if (end < raw.length && /[\uD800-\uDBFF]/.test(raw.charAt(end - 1))) end--;
    chunks.push(raw.slice(offset, end));
    offset = end;
  }
  return chunks.length ? chunks : [''];
}

function readerUtf8ByteLength(value) {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7F) bytes++;
    else if (code <= 0x7FF) bytes += 2;
    else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xDC00 && value.charCodeAt(i + 1) <= 0xDFFF) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}

function readReaderBookChunks(props, ownerKey, count) {
  let raw = '';
  for (let i = 0; i < Number(count || 0); i++) raw += props.getProperty(READER_BOOKS_PREFIX + ownerKey + '_' + i) || '';
  return normalizeReaderBookRows(raw || '[]');
}

function deleteReaderBookChunks(props, ownerKey, count) {
  for (let i = 0; i < Number(count || 0); i++) props.deleteProperty(READER_BOOKS_PREFIX + ownerKey + '_' + i);
}

function normalizeReaderPermissionRows(raw) {
  let rows;
  try { rows = JSON.parse(String(raw || '[]')); }
  catch (err) { throw new Error('A megosztási jogosultságok listája nem olvasható.'); }
  if (!Array.isArray(rows) || rows.length > 2000) throw new Error('A megosztási jogosultságok listája érvénytelen.');
  return rows.filter(function (row) {
    return row && /^[A-Za-z0-9_-]{1,200}$/.test(String(row.fileId || '')) &&
      /^[A-Za-z0-9_-]{1,200}$/.test(String(row.permissionId || ''));
  }).map(function (row) { return { fileId: String(row.fileId), permissionId: String(row.permissionId) }; });
}

function writeReaderPermissionChunks(props, ownerKey, permissions) {
  const chunks = splitReaderBookPayload(JSON.stringify(permissions || []));
  for (let i = 0; i < chunks.length; i++) props.setProperty(READER_PERMISSION_PREFIX + ownerKey + '_' + i, chunks[i]);
  return chunks.length;
}

function readReaderPermissionChunks(props, ownerKey, count) {
  let raw = '';
  for (let i = 0; i < Number(count || 0); i++) raw += props.getProperty(READER_PERMISSION_PREFIX + ownerKey + '_' + i) || '';
  return normalizeReaderPermissionRows(raw || '[]');
}

function deleteReaderPermissionChunks(props, ownerKey, count) {
  for (let i = 0; i < Number(count || 0); i++) props.deleteProperty(READER_PERMISSION_PREFIX + ownerKey + '_' + i);
}

// Apps Script runs as the deployment owner. It creates and records only the
// exact anyone-reader permissions it creates; pre-existing permissions remain untouched.
function ensureReaderBookSharing(books) {
  const created = [];
  try {
    (books || []).forEach(function (book) {
      const fileId = String(book && book[0] || '').trim();
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(fileId)) return;
      const base = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '/permissions';
      const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
      const listed = UrlFetchApp.fetch(base + '?fields=permissions(id,type,role,allowFileDiscovery)', { method: 'get', headers: headers, muteHttpExceptions: true });
      const listCode = listed.getResponseCode();
      if (listCode < 200 || listCode >= 300) throw new Error('A Drive-jogosultságok nem olvashatók (' + listCode + ').');
      const permissions = JSON.parse(listed.getContentText() || '{}').permissions || [];
      if (permissions.some(function (permission) { return permission.type === 'anyone' && permission.role === 'reader'; })) return;
      const response = UrlFetchApp.fetch(base, {
        method: 'post', contentType: 'application/json',
        headers: headers,
        payload: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false }),
        muteHttpExceptions: true
      });
      const code = response.getResponseCode();
      if (code < 200 || code >= 300) throw new Error('A Drive-megosztás nem sikerült (' + code + ').');
      const permission = JSON.parse(response.getContentText() || '{}');
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(String(permission.id || ''))) throw new Error('A Drive nem adott jogosultságazonosítót.');
      created.push({ fileId: fileId, permissionId: permission.id });
    });
    return created;
  } catch (err) {
    revokeReaderBookPermissions(created);
    throw err;
  }
}

function revokeReaderBookPermissions(permissions) {
  let success = true;
  (permissions || []).forEach(function (permission) {
    if (!permission || !/^[A-Za-z0-9_-]{1,200}$/.test(String(permission.fileId || '')) ||
        !/^[A-Za-z0-9_-]{1,200}$/.test(String(permission.permissionId || ''))) return;
    try {
      const response = UrlFetchApp.fetch(
        'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(permission.fileId) + '/permissions/' + encodeURIComponent(permission.permissionId),
        { method: 'delete', headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }
      );
      const code = response.getResponseCode();
      if (!((code >= 200 && code < 300) || code === 404)) success = false;
    } catch (err) { success = false; }
  });
  return success;
}

function revokeReaderTokenPermissions(props, token, record) {
  const count = Number(record && record.permissionChunks || 0);
  if (!count) return true;
  const permissions = readReaderPermissionChunks(props, token, count);
  if (!revokeReaderBookPermissions(permissions)) return false;
  deleteReaderPermissionChunks(props, token, count);
  return true;
}

function createReaderPairingManifestPage(p) {
  const nonce = String(p.nonce || '').trim().toLowerCase();
  const returnUrl = String(p.returnUrl || '').trim();
  if (!/^[a-f0-9]{48}$/.test(nonce) || !isAllowedEbookReaderUrl(returnUrl)) return readerPairingError(p, 'Érvénytelen párosítás', 'A párosítási kérés hibás vagy nem engedélyezett olvasóoldalról érkezett.');
  let books;
  try { books = normalizeReaderBookRows(p.books); }
  catch (err) { return readerPairingError(p, 'Érvénytelen könyvlista', err.message); }
  const omittedCount = Math.max(0, Math.min(2000, Number(p.omittedCount) || 0));

  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  let code;
  try {
    cleanupExpiredRecords();
    code = createUniqueCode();
    const chunks = writeReaderBookChunks(props, code, books);
    props.setProperty(READER_PAIR_PREFIX + code, JSON.stringify({ returnUrl: returnUrl, expiresAt: Date.now() + TTL_MS, bookChunks: chunks, omittedCount: omittedCount }));
  } catch (err) {
    return readerPairingError(p, 'A párosítás nem sikerült', 'A kód létrehozása közben hiba történt. Kérj új kódot.');
  } finally { lock.releaseLock(); }
  return embeddedCodePage(code, 'Írd be ezt a kódot az e-book olvasón:', true, 'grapes-reader-pairing-code', nonce, ebookParentOriginForUrl(returnUrl));
}

function createTransferPage(p) {
  const fileId = String(p.fileId || '').trim();
  const returnUrl = String(p.returnUrl || '').trim();
  if (!fileId || !returnUrl) return HtmlService.createHtmlOutput('<h2>Hiányzó adatok</h2><p>A fileId és returnUrl kötelező.</p>');
  if (!isAllowedEbookReturnUrl(returnUrl)) {
    return HtmlService.createHtmlOutput('<h2>Érvénytelen visszatérési cím</h2><p>Az átvitel csak a hivatalos Grapes oldalra térhet vissza.</p>');
  }

  let file;
  try { file = DriveApp.getFileById(fileId); }
  catch (err) { return HtmlService.createHtmlOutput('<h2>Nem sikerült elérni a fájlt.</h2><p>Drive hozzáférési hiba.</p>'); }

  try {
    if (file.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      return HtmlService.createHtmlOutput('<h2>A fájl nincs megosztva</h2><p>A Grapes csak már nyilvános linkkel megosztott e-bookot tud átvinni.</p>');
    }
  } catch (err) {
    return HtmlService.createHtmlOutput('<h2>Megosztási állapot nem ellenőrizhető</h2><p>A fájl nem használható átvitelhez.</p>');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let code;
  try {
    cleanupExpiredRecords();
    code = createUniqueCode();
    PropertiesService.getScriptProperties().setProperty(STORE_PREFIX + code, JSON.stringify({
      fileId: fileId,
      name: file.getName(),
      returnUrl: returnUrl,
      expiresAt: Date.now() + TTL_MS
    }));
  } finally { lock.releaseLock(); }

  if (p.embed === '1') return embeddedCodePage(code, file.getName(), false);
  const base = ScriptApp.getService().getUrl();
  const pairUrl = returnUrl + '?ebook-pair=' + encodeURIComponent(code);
  const downloadUrl = base + '?action=download&code=' + encodeURIComponent(code);
  const qrUrl = 'https://quickchart.io/qr?text=' + encodeURIComponent(pairUrl) + '&size=280';

  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Grapes E-book Transfer</title>' +
    '<style>body{font-family:system-ui,sans-serif;max-width:680px;margin:0 auto;padding:32px;text-align:center}img{max-width:280px;width:100%;border:1px solid #ddd;border-radius:12px}.code{font-size:42px;letter-spacing:.18em;font-weight:800;margin:20px 0}.muted{color:#666}a{word-break:break-all}</style></head><body>' +
    '<h1>Grapes E-book Transfer</h1><p>' + escapeHtml(file.getName()) + '</p><img src="' + qrUrl + '" alt="QR-kód"><div class="code">' + code + '</div><p>A kód 20 percig érvényes.</p><p class="muted">QR-kódos párosítás:</p><p><a href="' + escapeHtml(pairUrl) + '">' + escapeHtml(pairUrl) + '</a></p><p><a href="' + escapeHtml(downloadUrl) + '">Közvetlen letöltés</a></p></body></html>'
  );
}

function resolveTransfer(p) {
  const code = String(p.code || '').trim().toUpperCase();
  if (!isPairCode(code)) return HtmlService.createHtmlOutput('<h2>Érvénytelen kód</h2><p>A párosítási kód 6 karakteres.</p>');

  const key = STORE_PREFIX + code;
  const raw = PropertiesService.getScriptProperties().getProperty(key);
  if (!raw) return HtmlService.createHtmlOutput('<h2>A kód nem található</h2><p>Lehet, hogy lejárt vagy már felhasználták.</p>');

  const record = JSON.parse(raw);
  if (Date.now() >= Number(record.expiresAt)) {
    PropertiesService.getScriptProperties().deleteProperty(key);
    return HtmlService.createHtmlOutput('<h2>Lejárt kód</h2><p>Kérj új párosítási kódot.</p>');
  }

  try {
    if (DriveApp.getFileById(record.fileId).getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      return HtmlService.createHtmlOutput('<h2>A fájl már nincs megosztva.</h2>');
    }
  } catch (err) { return HtmlService.createHtmlOutput('<h2>A fájl nem érhető el.</h2>'); }

  const downloadUrl = 'https://drive.usercontent.google.com/download?id=' + encodeURIComponent(record.fileId) + '&export=download&confirm=t';
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Letöltés</title><style>body{font-family:system-ui,sans-serif;max-width:620px;margin:0 auto;padding:32px;text-align:center}a{display:inline-block;padding:14px 20px;border-radius:10px;background:#111;color:#fff;text-decoration:none}</style></head><body><h1>Grapes E-book Transfer</h1><p>' + escapeHtml(record.name) + '</p><p><a href="' + escapeHtml(downloadUrl) + '">E-book letöltése</a></p><p><a href="' + escapeHtml(record.returnUrl) + '">Vissza a Grapeshez</a></p></body></html>');
}

function createReaderPairingId() {
  const props = PropertiesService.getScriptProperties();
  for (let attempt = 0; attempt < 20; attempt++) {
    const id = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toUpperCase();
    if (!props.getProperty(READER_PAIR_PREFIX + id)) return id;
  }
  throw new Error('Nem sikerült egyedi párosítási azonosítót generálni.');
}

function startReaderPairingPage(p) {
  const returnUrl = String(p.returnUrl || '').trim();
  const readerUrl = String(p.readerUrl || '').trim();
  const nonce = String(p.nonce || '').trim().toLowerCase();
  if (!isAllowedEbookReturnUrl(returnUrl) || !isAllowedEbookReaderUrl(readerUrl) || !/^[a-f0-9]{48}$/.test(nonce)) {
    return readerPairingError(p, 'Érvénytelen párosítás', 'Az olvasó vagy az alkalmazás címe nincs engedélyezve.');
  }
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  let pairingId;
  try {
    cleanupExpiredRecords();
    pairingId = createReaderPairingId();
    props.setProperty(READER_PAIR_PREFIX + pairingId, JSON.stringify({
      status: 'pending',
      returnUrl: returnUrl,
      readerUrl: readerUrl,
      createdAt: Date.now(),
      expiresAt: Date.now() + READER_PAIRING_TTL_MS
    }));
  } finally { lock.releaseLock(); }

  const appUrl = new URL(returnUrl);
  appUrl.searchParams.set('ebook-pair', pairingId);
  const statusUrl = ScriptApp.getService().getUrl() + '?action=reader-pair-status&id=' + encodeURIComponent(pairingId) + '&embed=1';
  const payload = JSON.stringify({
    type: 'grapes-reader-pairing-started',
    nonce: nonce,
    pairingId: pairingId,
    qrUrl: appUrl.toString(),
    statusUrl: statusUrl,
    expiresInSeconds: Math.round(READER_PAIRING_TTL_MS / 1000)
  });
  return HtmlService.createHtmlOutput('<!doctype html><html><body><script>(function(){var payload=' + payload + ';var target=' + JSON.stringify(ebookParentOriginForUrl(readerUrl)) + ';function send(){window.top.postMessage(payload,target)}[0,250,750,1500,3000].forEach(function(delay){setTimeout(send,delay)})})();</scr' + 'ipt></body></html>');
}

function readerPairStatusPage(p) {
  const pairingId = String(p.id || '').trim().toUpperCase();
  if (!/^[A-F0-9]{64}$/.test(pairingId)) return readerMessagePage('Érvénytelen párosítás', 'Kérj új QR-kódot.');
  const props = PropertiesService.getScriptProperties();
  const key = READER_PAIR_PREFIX + pairingId;
  const raw = props.getProperty(key);
  if (!raw) return readerMessagePage('A párosítás lejárt', 'Kérj új QR-kódot.');
  let record;
  try { record = JSON.parse(raw); } catch (err) { props.deleteProperty(key); return readerMessagePage('Hibás párosítás', 'Kérj új QR-kódot.'); }
  if (Date.now() >= Number(record.expiresAt || 0)) {
    props.deleteProperty(key);
    return readerMessagePage('A párosítás lejárt', 'Kérj új QR-kódot.', record.readerUrl || ebookReaderReturnUrl());
  }
  if (record.status === 'paired' && /^[A-F0-9]{64}$/.test(String(record.pairedToken || ''))) {
    const payload = JSON.stringify({ type: 'grapes-reader-pairing-complete', token: record.pairedToken });
    const target = ebookParentOriginForUrl(record.readerUrl || ebookReaderReturnUrl());
    return HtmlService.createHtmlOutput('<!doctype html><html><body><p>A párosítás kész. Az olvasókönyvtár megnyitása…</p><script>(function(){var payload=' + payload + ';var target=' + JSON.stringify(target) + ';function send(){window.top.postMessage(payload,target)}[0,250,750,1500,3000].forEach(function(delay){setTimeout(send,delay)})})();</scr' + 'ipt></body></html>');
  }
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta http-equiv="refresh" content="3"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Párosítás folyamatban</title></head><body><p>Várakozás a telefonos jóváhagyásra…</p></body></html>');
}

function readerPairingApprovedPage(p) {
  const nonce = String((p && p.nonce) || '').trim().toLowerCase();
  if (!/^[a-f0-9]{48}$/.test(nonce)) return readerMessagePage('Párosítás kész', 'Az olvasó párosítása sikerült.');
  const payload = JSON.stringify({ type: 'grapes-reader-pairing-approved', nonce: nonce });
  return HtmlService.createHtmlOutput('<!doctype html><html><body><p>A párosítás sikerült.</p><script>(function(){var payload=' + payload + ';var target=' + JSON.stringify(ebookParentOriginForUrl(p && p.returnUrl)) + ';function send(){window.top.postMessage(payload,target)}[0,250,750,1500,3000].forEach(function(delay){setTimeout(send,delay)})})();</scr' + 'ipt></body></html>');
}

function approveReaderPairingPage(p) {
  const pairingId = String(p.pairingId || '').trim().toUpperCase();
  const returnUrl = String(p.returnUrl || '').trim();
  if (!/^[A-F0-9]{64}$/.test(pairingId) || !isAllowedEbookReturnUrl(returnUrl)) {
    return readerPairingError(p, 'Érvénytelen párosítás', 'A QR-kód vagy az alkalmazás címe érvénytelen.');
  }
  let books;
  try { books = normalizeReaderBookRows(p.books); }
  catch (err) { return readerPairingError(p, 'Érvénytelen könyvlista', err.message); }
  const omittedCount = Math.max(0, Math.min(2000, Number(p.omittedCount) || 0));
  const props = PropertiesService.getScriptProperties();
  const key = READER_PAIR_PREFIX + pairingId;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let createdPermissions = [];
  try {
    const raw = props.getProperty(key);
    if (!raw) return readerPairingError(p, 'Lejárt párosítás', 'A QR-kód már nem érvényes. Indíts új párosítást az olvasón.');
    const record = JSON.parse(raw);
    if (Date.now() >= Number(record.expiresAt || 0) || record.status !== 'pending' || record.returnUrl !== returnUrl) {
      return readerPairingError(p, 'Érvénytelen párosítás', 'A QR-kód lejárt, már felhasználták, vagy másik alkalmazáshoz tartozik.');
    }
    createdPermissions = ensureReaderBookSharing(books);
    const token = createReaderToken();
    const tokenChunks = writeReaderBookChunks(props, token, books);
    const permissionChunks = writeReaderPermissionChunks(props, token, createdPermissions);
    props.setProperty(READER_TOKEN_PREFIX + token, JSON.stringify({
      returnUrl: record.readerUrl || ebookReaderReturnUrl(),
      bookChunks: tokenChunks,
      permissionChunks: permissionChunks,
      omittedCount: omittedCount,
      createdAt: Date.now(),
      expiresAt: Date.now() + READER_TOKEN_TTL_MS
    }));
        record.status = 'paired';
    record.pairedToken = token;
    record.pairedAt = Date.now();
    record.expiresAt = Date.now() + READER_TOKEN_TTL_MS;
    record.omittedCount = omittedCount;
    props.setProperty(key, JSON.stringify(record));
  } catch (err) {
    if (createdPermissions.length) revokeReaderBookPermissions(createdPermissions);
    return readerPairingError(p, 'A párosítás nem sikerült', 'A könyvtár átadása közben hiba történt. Próbáld újra.');
  } finally { lock.releaseLock(); }
  return readerPairingApprovedPage(p);
}

function createReaderPairingPage(p) {
  const markerId = String(p.markerId || '').trim();
  const nonce = String(p.nonce || '').trim().toLowerCase();
  const returnUrl = String(p.returnUrl || '').trim();
  if (!markerId || !/^[a-f0-9]{48}$/.test(nonce) || !isAllowedEbookReaderUrl(returnUrl)) {
    return readerMessagePage('Érvénytelen párosítás', 'A párosítási kérés hibás vagy nem engedélyezett olvasóoldalról érkezett.');
  }

  let marker;
  try { marker = DriveApp.getFileById(markerId); }
  catch (err) { return readerMessagePage('A párosítás nem indítható', 'A hitelesítő fájl nem érhető el.'); }

  try {
    if (marker.isTrashed()) return readerMessagePage('A párosítás már felhasznált', 'Kérj új párosítási kódot a Grapes könyvtárkezelőből.');
    const payload = JSON.parse(marker.getBlob().getDataAsString());
    const createdAt = Number(payload.createdAt);
    if (payload.kind !== 'grapes-reader-pairing' || String(payload.nonce || '').toLowerCase() !== nonce || !createdAt || Date.now() - createdAt > READER_MARKER_TTL_MS || createdAt - Date.now() > 60000) {
      return readerMessagePage('Lejárt vagy hibás párosítás', 'Kérj új párosítási kódot a Grapes könyvtárkezelőből.');
    }

    let verifiedFolder = null;
    const parents = marker.getParents();
    while (parents.hasNext()) {
      const folder = parents.next();
      if (folder.getId() === String(payload.folderId || '') && folder.getName() === ebookFolderName()) {
        verifiedFolder = folder;
        break;
      }
    }
    if (!verifiedFolder) return readerMessagePage('Érvénytelen könyvtár', 'A párosítási fájl nem a Grapes E-book Library mappában található.');

    // A böngészős drive.file scope nem feltétlenül látja a korábban kézzel
    // létrehozott azonos nevű mappát. A broker ezért a hitelesített mappa mellett
    // az összes "Grapes E-book Library" mappát összefogja.
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    let code;
    try {
      cleanupExpiredRecords();
      code = createUniqueCode();
      PropertiesService.getScriptProperties().setProperty(READER_PAIR_PREFIX + code, JSON.stringify({
        folderId: verifiedFolder.getId(),
        returnUrl: returnUrl,
        expiresAt: Date.now() + TTL_MS
      }));
      marker.setTrashed(true);
    } finally { lock.releaseLock(); }

    if (p.embed === '1') return embeddedCodePage(code, 'Írd be ezt a kódot az e-book olvasón:', true, 'grapes-reader-pairing-code', nonce, ebookParentOriginForUrl(returnUrl));
    return HtmlService.createHtmlOutput(
      '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>E-olvasó párosítás</title>' +
      '<style>body{font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:28px;text-align:center}.code{font-size:42px;font-weight:bold;letter-spacing:.18em;margin:24px 0}.box{border:1px solid #bbb;padding:22px;border-radius:8px}a{color:#111}</style></head><body>' +
      '<div class="box"><h1>E-olvasó párosítása</h1><p>Írd be ezt a kódot az e-book olvasón:</p><div class="code">' + code + '</div><p>A kód 20 percig érvényes és egyszer használható.</p><p><a href="' + escapeHtml(returnUrl) + '">Könnyített e-olvasó oldal</a></p></div></body></html>'
    );
  } catch (err) {
    return readerMessagePage('A párosítás nem sikerült', 'A hitelesítő fájl ellenőrzése közben hiba történt.');
  }
}

function pairReader(p) {
  const code = String(p.code || '').trim().toUpperCase();
  if (!isPairCode(code)) return readerMessagePage('Érvénytelen kód', 'A párosítási kód 6 karakteres.');

  const props = PropertiesService.getScriptProperties();
  const key = READER_PAIR_PREFIX + code;
  const raw = props.getProperty(key);
  if (!raw) {
    if (props.getProperty(STORE_PREFIX + code)) return readerMessagePage('Ez könyvküldési kód', 'Az e-olvasó párosításához az Új könyv sáv E-olvasó párosítása gombjával kért kódot használd.');
    return readerMessagePage('A kód nem található', 'Kérj új kódot az E-olvasó párosítása gombbal. A kód 20 percig érvényes és egyszer használható.');
  }

  let record;
  try { record = JSON.parse(raw); }
  catch (err) { props.deleteProperty(key); return readerMessagePage('Hibás párosítás', 'Kérj új párosítási kódot.'); }
  if (Date.now() >= Number(record.expiresAt)) {
    props.deleteProperty(key);
    return readerMessagePage('Lejárt kód', 'Kérj új párosítási kódot a Grapes könyvtárkezelőből.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let token;
  try {
    const current = props.getProperty(key);
    if (!current) return readerMessagePage('A kód már felhasznált', 'Ez a párosítási kód csak egyszer használható.');
    const currentRecord = JSON.parse(current);
    if (/^[A-F0-9]{64}$/.test(String(currentRecord.pairedToken || ''))) {
      // Régi e-reader böngészők néha nem követik az első átirányítást. A kód
      // frissítése ezért ugyanahhoz a már létrehozott tokenhez tér vissza.
      token = currentRecord.pairedToken;
    } else {
      const books = currentRecord.bookChunks ? readReaderBookChunks(props, code, currentRecord.bookChunks) : [];
      const createdPermissions = ensureReaderBookSharing(books);
      token = createReaderToken();
      // A nulla könyves pillanatkép is valódi, új típusú párosítás. Ha ezt 0-val
      // jelölnénk, a readerLibraryPage régi Drive-mappás tokennek nézné, és egy
      // másik Google-fióknál elérhetetlen folderId-t próbálna megnyitni.
      const bookChunks = currentRecord.bookChunks ? writeReaderBookChunks(props, token, books) : 0;
      const permissionChunks = writeReaderPermissionChunks(props, token, createdPermissions);
      props.setProperty(READER_TOKEN_PREFIX + token, JSON.stringify({
        folderId: record.folderId,
        returnUrl: record.returnUrl || ebookReaderReturnUrl(),
        bookChunks: bookChunks,
        permissionChunks: permissionChunks,
        omittedCount: Math.max(0, Number(currentRecord.omittedCount) || 0),
        createdAt: Date.now(),
        lastSeenAt: Date.now()
      }));
      deleteReaderBookChunks(props, code, currentRecord.bookChunks);
      props.setProperty(key, JSON.stringify({ expiresAt: currentRecord.expiresAt, pairedToken: token }));
    }
  } finally { lock.releaseLock(); }

  return readerPairingCompletePage(token, record.returnUrl || ebookReaderReturnUrl());
}

function readerPairingCompletePage(token, readerUrl) {
  const landing = (readerUrl || ebookReaderReturnUrl()) + '?reader-token=' + encodeURIComponent(token);
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta http-equiv="refresh" content="1;url=' + escapeHtml(landing) + '"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Párosítás kész</title>' +
    '<style>body{font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:28px;text-align:center}a{display:block;margin:16px 0;padding:14px;border:1px solid #111;color:#111;font-weight:bold;text-decoration:none}.primary{background:#111;color:#fff}</style></head><body>' +
    '<h1>Párosítás kész</h1><p>A tartós párosítás mentése és a könyvtár megnyitása folyamatban…</p>' +
    '<p><a class="primary" href="' + escapeHtml(landing) + '">Párosítás mentése és könyvtár megnyitása</a></p>' +
    '</body></html>'
  );
}

function readerLibraryPage(p) {
  const token = String(p.token || '').trim().toUpperCase();
  if (!/^[A-F0-9]{64}$/.test(token)) return readerMessagePage('Érvénytelen olvasó', 'Párosítsd újra az e-book olvasót.');

  const props = PropertiesService.getScriptProperties();
  const key = READER_TOKEN_PREFIX + token;
  const raw = props.getProperty(key);
  if (!raw) return readerExpiredPage();

  let record;
  try { record = JSON.parse(raw); }
  catch (err) { props.deleteProperty(key); return readerExpiredPage(); }

  const createdAt = Number(record.createdAt || 0);
  if (!createdAt || Date.now() - createdAt > READER_TOKEN_TTL_MS || (record.expiresAt && Date.now() >= Number(record.expiresAt))) {
    if (!revokeReaderTokenPermissions(props, token, record)) {
      return readerMessagePage('A párosítás lejárt', 'A linkmegosztás visszavonása átmenetileg nem sikerült. Próbáld újra később.');
    }
    deleteReaderBookChunks(props, token, record.bookChunks);
    props.deleteProperty(key);
    return readerExpiredPage(undefined, undefined, record.returnUrl);
  }


  let scan = { books: [], skippedCount: 0, skippedNames: [] };
  if (record.bookChunks) {
    scan.books = readReaderBookChunks(props, token, record.bookChunks).map(function (row) { return { id: row[0], name: row[1], size: row[2], updatedAt: row[3] }; });
  } else {
    if (!record.folderId) {
      props.deleteProperty(key);
      return readerExpiredPage('A korábbi párosítás érvénytelen', 'Az elavult olvasóazonosítót töröltük. Párosítsd újra az e-book olvasót.', record.returnUrl);
    }
    let folder;
    try { folder = DriveApp.getFolderById(record.folderId); }
    catch (err) {
      props.deleteProperty(key);
      return readerExpiredPage('A könyvtár nem érhető el', 'A korábbi párosítást töröltük. Párosítsd újra az e-book olvasót.', record.returnUrl);
    }
    // Régi párosításoknál megmarad a dinamikus Drive-mappa beolvasása.
    const folders = getReaderLibraryFolders(folder);
    scan = scanReaderLibraryFolders(folders);
    if (scan.createdPermissions && scan.createdPermissions.length) {
      const previous = readReaderPermissionChunks(props, token, record.permissionChunks);
      record.permissionChunks = writeReaderPermissionChunks(props, token, previous.concat(scan.createdPermissions));
      props.setProperty(key, JSON.stringify(record));
    }
  }
  const books = scan.books;
  books.sort(function (a, b) { return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });
  const omittedCount = Math.max(0, Number(record.omittedCount) || 0);

  const base = ScriptApp.getService().getUrl();
  let items = '';
  for (let i = 0; i < books.length; i++) {
    const book = books[i];
    const downloadUrl = 'https://drive.usercontent.google.com/download?id=' + encodeURIComponent(book.id) + '&export=download&confirm=t';
    items += '<li class="book" data-book-id="' + escapeHtml(book.id) + '"><div class="book__info"><strong>' + escapeHtml(book.name) + '</strong><span>' + escapeHtml(formatBytes(book.size)) + '</span><span class="download-state" aria-live="polite"></span></div><a class="download-button" data-download-id="' + escapeHtml(book.id) + '" href="' + escapeHtml(downloadUrl) + '">Letöltés</a></li>';
  }
  if (!items) items = '<li class="empty">Még nincs e-olvasóra megosztott könyv.</li>';

  const refreshUrl = base + '?action=reader&token=' + encodeURIComponent(token);
  const savedReaderUrl = (record.returnUrl || ebookReaderReturnUrl()) + '?reader-token=' + encodeURIComponent(token);
  const revokeUrl = base + '?action=revoke-reader&token=' + encodeURIComponent(token);
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Grapes E-book Könyvtár</title>' +
    '<style>body{font-family:Arial,sans-serif;max-width:720px;margin:0 auto;padding:18px;background:#fff;color:#111}h1{font-size:24px}ul{list-style:none;padding:0;margin:20px 0}.book{display:flex;align-items:center;gap:12px;border:1px solid #999;padding:14px;margin:0 0 10px;color:#111}.book__info{min-width:0;flex:1}.book strong{display:block;font-size:17px;word-break:break-word}.book span{display:block;margin-top:5px;font-size:12px;color:#555}.book .download-state{font-size:13px;font-weight:bold;color:#176b2c}.download-button{flex:0 0 auto;display:inline-block;padding:10px 14px;border:1px solid #111;background:#111;color:#fff;text-decoration:none;font-weight:bold}.book[data-downloaded="true"]{border-color:#6b8f72;background:#f6faf7}.book[data-downloaded="true"] .download-button{background:#fff;color:#111}.empty{padding:18px;border:1px solid #bbb}.nav a{display:inline-block;margin:4px 12px 4px 0;color:#111}@media(max-width:480px){.book{align-items:stretch;flex-direction:column}.download-button{text-align:center}}</style></head><body>' +
    '<h1>Grapes E-book Könyvtár</h1><p>' + books.length + ' könyv érhető el.' + (omittedCount ? ' A párosításkor ' + omittedCount + ' további könyv nem volt átadható vagy nem a Grapes könyvtármappában volt.' : '') + (scan.skippedCount ? ' ' + scan.skippedCount + ' támogatott fájlt nem sikerült elérhetővé tenni.' : '') + '</p><div class="nav"><a href="' + escapeHtml(refreshUrl) + '">Frissítés</a><a href="' + escapeHtml(savedReaderUrl) + '">Olvasóoldal</a><a href="' + escapeHtml(revokeUrl) + '">Eszköz leválasztása</a></div><ul>' + items + '</ul>' + (scan.skippedNames.length ? '<p class="empty">Nem hozzáférhető: ' + escapeHtml(scan.skippedNames.join(', ')) + '</p>' : '') + '<script>(function(){var KEY="grapes-ebook-downloaded";var state={};try{state=JSON.parse(localStorage.getItem(KEY)||"{}")||{}}catch(e){}function paint(){var books=document.querySelectorAll("[data-book-id]");for(var i=0;i<books.length;i++){var id=books[i].getAttribute("data-book-id");var done=!!state[id];books[i].setAttribute("data-downloaded",done?"true":"false");var label=books[i].querySelector(".download-state");if(label)label.textContent=done?"✓ Letöltve":""}}var links=document.querySelectorAll("[data-download-id]");for(var i=0;i<links.length;i++){links[i].addEventListener("click",function(){var id=this.getAttribute("data-download-id");state[id]=Date.now();try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}paint()})}paint()}());<\/script></body></html>'
  );
}

function getReaderLibraryFolders(primaryFolder) {
  const folders = [];
  const seenIds = {};

  function add(folder) {
    if (!folder) return;
    const id = folder.getId();
    if (seenIds[id]) return;
    seenIds[id] = true;
    folders.push(folder);
  }

  add(primaryFolder);

  try {
    const matches = DriveApp.getFoldersByName(ebookFolderName());
    while (matches.hasNext()) add(matches.next());
  } catch (err) {
    // A hitelesített elsődleges mappával akkor is tovább tudunk menni.
  }

  return folders;
}

function scanReaderLibraryFolders(rootFolders) {
  const state = {
    books: [],
    createdPermissions: [],
    seenFolderIds: {},
    seenFileIds: {},
    skippedCount: 0,
    skippedNames: []
  };

  for (let i = 0; i < rootFolders.length; i++) {
    scanReaderFolderRecursive(rootFolders[i], state);
  }
  return state;
}

function scanReaderFolderRecursive(folder, state) {
  let folderId;
  try { folderId = folder.getId(); }
  catch (err) { return; }
  if (state.seenFolderIds[folderId]) return;
  state.seenFolderIds[folderId] = true;

  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    const name = file.getName();
    if (!isAllowedBook(name)) continue;

    let fileId;
    try { fileId = file.getId(); }
    catch (err) { continue; }
    if (state.seenFileIds[fileId]) continue;
    state.seenFileIds[fileId] = true;

    try {
      if (file.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
        try {
          const created = ensureReaderBookSharing([[fileId, name, file.getSize(), 0]]);
          state.createdPermissions = (state.createdPermissions || []).concat(created);
        } catch (err) {
          state.skippedCount++;
          if (state.skippedNames.length < 8) state.skippedNames.push(name);
          continue;
        }
      }
      let updatedAt = 0;
      try { updatedAt = file.getLastUpdated().getTime(); } catch (err) {}
      state.books.push({ id: fileId, name: name, size: file.getSize(), updatedAt: updatedAt });
    } catch (err) {
      state.skippedCount++;
      if (state.skippedNames.length < 8) state.skippedNames.push(name);
    }
  }

  // A könyvek lehetnek szerző/sorozat szerinti almappákban is.
  // Ezeket rekurzívan bejárjuk, nem csak a könyvtár gyökerét.
  try {
    const children = folder.getFolders();
    while (children.hasNext()) scanReaderFolderRecursive(children.next(), state);
  } catch (err) {
    // Egy problémás almappa ne akadályozza a többi könyv listázását.
  }
}

function syncReaderLibrarySharing(folder) {
  return scanReaderLibraryFolders([folder]).books;
}

function revokeReaderPage(p) {
  const token = String(p.token || '').trim().toUpperCase();
  let readerUrl = ebookReaderReturnUrl();
  if (/^[A-F0-9]{64}$/.test(token)) {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(READER_TOKEN_PREFIX + token);
    if (raw) {
      try {
        const record = JSON.parse(raw);
        readerUrl = record.returnUrl || readerUrl;
        if (!revokeReaderTokenPermissions(props, token, record)) {
          return readerMessagePage('A leválasztás nem teljes', 'A Drive-linkmegosztások visszavonása nem sikerült. A párosítás aktív maradt; próbáld újra később.');
        }
        deleteReaderBookChunks(props, token, record.bookChunks);
      } catch (err) {
        return readerMessagePage('A leválasztás nem teljes', 'A jogosultságok állapotát nem sikerült ellenőrizni. A párosítás aktív maradt.');
      }
    }
    props.deleteProperty(READER_TOKEN_PREFIX + token);
  }
  const landing = readerUrl + '?forget=1';
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta http-equiv="refresh" content="0;url=' + escapeHtml(landing) + '"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leválasztva</title></head><body><p>Az e-olvasó leválasztva.</p><p><a href="' + escapeHtml(landing) + '">Vissza az olvasóoldalra</a></p></body></html>');
}

function readerExpiredPage(title, message, readerUrl) {
  const landing = (readerUrl || ebookReaderReturnUrl()) + '?forget=1';
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta http-equiv="refresh" content="1;url=' + escapeHtml(landing) + '"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title || 'A párosítás lejárt') + '</title><style>body{font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:28px;text-align:center}a{color:#111}</style></head><body><h1>' + escapeHtml(title || 'A párosítás lejárt') + '</h1><p>' + escapeHtml(message || 'Nyisd meg az e-olvasó oldalt és párosítsd újra az eszközt.') + '</p><p>Az újrapárosító oldal megnyílik…</p><p><a href="' + escapeHtml(landing) + '">Újrapárosítás most</a></p></body></html>');
}

function readerMessagePage(title, message, link) {
  const href = link || ebookReaderReturnUrl();
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title) + '</title><style>body{font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:28px;text-align:center}a{color:#111}</style></head><body><h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(message) + '</p><p><a href="' + escapeHtml(href) + '">E-olvasó oldal</a></p></body></html>');
}

function maintainScriptProperties() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    cleanupExpiredRecords();
    const props = PropertiesService.getScriptProperties();
    const records = props.getProperties();
    let rewrittenOwners = 0;
    Object.keys(records).forEach(function (key) {
      if (key.indexOf(READER_PAIR_PREFIX) !== 0 && key.indexOf(READER_TOKEN_PREFIX) !== 0) return;
      try {
        const record = JSON.parse(records[key]);
        const oldCount = Number(record.bookChunks || 0);
        if (oldCount <= 0) return;
        const ownerKey = key.indexOf(READER_PAIR_PREFIX) === 0 ? key.slice(READER_PAIR_PREFIX.length) : key.slice(READER_TOKEN_PREFIX.length);
        const books = readReaderBookChunks(props, ownerKey, oldCount);
        const newCount = writeReaderBookChunks(props, ownerKey, books);
        record.bookChunks = newCount;
        props.setProperty(key, JSON.stringify(record));
        for (let i = newCount; i < oldCount; i++) props.deleteProperty(READER_BOOKS_PREFIX + ownerKey + '_' + i);
        rewrittenOwners++;
      } catch (err) {
        console.error('Reader book chunk compaction skipped for ' + key + ': ' + String(err && err.message || err));
      }
    });
    return { rewrittenOwners: rewrittenOwners, propertyCount: Object.keys(props.getProperties()).length };
  } finally { lock.releaseLock(); }
}

function cleanupExpiredRecords() {
  const props = PropertiesService.getScriptProperties();
  const records = props.getProperties();
  const now = Date.now();
  Object.keys(records).forEach(function (key) {
    if (key.indexOf(STORE_PREFIX) !== 0 && key.indexOf(READER_PAIR_PREFIX) !== 0 && key.indexOf(READER_TOKEN_PREFIX) !== 0) return;
    try {
      const record = JSON.parse(records[key]);
      if ((record.expiresAt !== undefined && Number(record.expiresAt) <= now) ||
          (key.indexOf(READER_TOKEN_PREFIX) === 0 && (Number(record.expiresAt || (Number(record.createdAt || 0) + READER_TOKEN_TTL_MS)) <= now))) {
        const ownerKey = key.indexOf(READER_PAIR_PREFIX) === 0 ? key.slice(READER_PAIR_PREFIX.length) : key.indexOf(READER_TOKEN_PREFIX) === 0 ? key.slice(READER_TOKEN_PREFIX.length) : '';
        if (key.indexOf(READER_TOKEN_PREFIX) === 0 && !revokeReaderTokenPermissions(props, ownerKey, record)) return;
        if (ownerKey) {
          deleteReaderBookChunks(props, ownerKey, record.bookChunks);
          if (key.indexOf(READER_TOKEN_PREFIX) === 0) deleteReaderPermissionChunks(props, ownerKey, record.permissionChunks);
        }
        props.deleteProperty(key);
      }
    } catch (err) {
      // Keep reader-token records when permission cleanup cannot be verified.
      // Losing the record would orphan an app-created public link.
      if (key.indexOf(READER_TOKEN_PREFIX) !== 0) props.deleteProperty(key);
    }
  });
}

function createUniqueCode() {
  const props = PropertiesService.getScriptProperties();
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    if (!props.getProperty(STORE_PREFIX + code) && !props.getProperty(READER_PAIR_PREFIX + code)) return code;
  }
  throw new Error('Nem sikerült egyedi kódot generálni.');
}

function createReaderToken() {
  const props = PropertiesService.getScriptProperties();
  for (let attempt = 0; attempt < 20; attempt++) {
    const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toUpperCase();
    if (!props.getProperty(READER_TOKEN_PREFIX + token)) return token;
  }
  throw new Error('Nem sikerült olvasóazonosítót generálni.');
}

function isPairCode(code) {
  if (code.length !== CODE_LENGTH) return false;
  for (let i = 0; i < code.length; i++) if (ALPHABET.indexOf(code.charAt(i)) < 0) return false;
  return true;
}

function isAllowedBook(name) {
  const match = String(name || '').toLowerCase().match(/\.([^.]+)$/);
  return !!match && ALLOWED_BOOK_EXTENSIONS.indexOf(match[1]) >= 0;
}

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!isFinite(value) || value <= 0) return '';
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
  return (value / (1024 * 1024)).toFixed(1) + ' MB';
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
