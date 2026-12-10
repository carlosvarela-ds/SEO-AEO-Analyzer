// Security layer for the popup. Loaded before popup.js (classic script, globals).
//
// Trust model: everything returned by the injected extractor (extractSEOData) is
// page-controlled and untrusted. Nothing from it reaches innerHTML, an href, a
// download filename or a navigation without passing through these helpers.
//
// Layers:
//   1. sanitizePageData()  - walks the extracted object once: strips control,
//                            bidi and zero-width characters, caps length, and
//                            records suspicious patterns (flags) for display.
//   2. escHtml()           - HTML-escapes every value at the sink (innerHTML,
//                            export template). Escaping makes markup inert.
//   3. safeHttpUrl()       - only http(s) URLs may become links or navigations.
//   4. cleanInput()        - user-typed input (filters, target keyword) is
//                            normalized before use.
//   5. scanSuspicious()    - detects expressions, function calls, base64 blobs,
//                            encoded payloads and shell commands. Detection only:
//                            the flagged text is still shown, but escaped.

(function () {
  var MAX_LEN = 5000;

  // Control chars (except tab/newline), bidi overrides/isolates, zero-width chars, BOM.
  var CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
  var BIDI_RE = /[‪-‮⁦-⁩]/g;
  var ZERO_WIDTH_RE = /[​-‏⁠-⁤﻿]/g;

  // Patterns that indicate expressions, code, encoded payloads or commands.
  var SUSPECT_PATTERNS = [
    ['script-tag', /<\s*\/?\s*script\b/i],
    ['embedded-element', /<\s*(iframe|object|embed|frame|base|meta\s+http-equiv)\b/i],
    ['event-handler', /\bon[a-z]{3,20}\s*=/i],
    ['javascript-uri', /\b(javascript|vbscript)\s*:/i],
    ['data-uri', /\bdata\s*:\s*[a-z]+\/[a-z0-9.+-]+[;,]/i],
    ['eval-or-function', /\b(eval|Function)\s*\(|\bnew\s+Function\b/],
    ['base64-decoder', /\b(atob|btoa)\s*\(/],
    ['base64-blob', /[A-Za-z0-9+]{80,}={0,2}/],
    ['char-code-encoding', /\bfromCharCode\s*\(|(?:\\x[0-9a-f]{2}){4,}|(?:\\u[0-9a-f]{4}){4,}/i],
    ['template-expression', /\$\{[^}]{1,200}\}|\{\{[^}]{1,200}\}\}/],
    ['command-substitution', /\$\([^)]{1,200}\)|`[^`]{1,200}`/],
    ['shell-command', /(?:^|[;&|]\s*|\s)(?:rm|curl|wget|bash|zsh|sh|powershell|cmd(?:\.exe)?|python[23]?|perl|nc|chmod|sudo|del)\s+[-\w\/.~]/i],
    ['shell-chaining', /&&|\|\|(?=\s*\w)|;\s*(?:rm|curl|wget|bash|sh)\b/i],
    ['bidi-control', /[‪-‮⁦-⁩]/],
    ['zero-width-char', /[​-‏⁠-⁤﻿]/]
  ];

  // Escape text for HTML element content and quoted attribute values.
  function escHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Only absolute http(s) URLs may be rendered as links or used for navigation.
  function safeHttpUrl(u) {
    try {
      var parsed = new URL(String(u || ''));
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
    } catch (e) {
      return '';
    }
  }

  // Remove invisible/control characters and cap length. Does not HTML-escape:
  // escaping happens at the sink so that textContent and innerHTML stay correct.
  function cleanText(v, max) {
    var s = String(v == null ? '' : v)
      .replace(CONTROL_RE, '')
      .replace(BIDI_RE, '')
      .replace(ZERO_WIDTH_RE, '');
    var limit = max || MAX_LEN;
    return s.length > limit ? s.slice(0, limit) : s;
  }

  // Detect suspicious patterns. Returns an array of category names (may be empty).
  function scanSuspicious(v) {
    var s = String(v == null ? '' : v);
    var found = [];
    for (var i = 0; i < SUSPECT_PATTERNS.length; i++) {
      if (SUSPECT_PATTERNS[i][1].test(s)) found.push(SUSPECT_PATTERNS[i][0]);
    }
    return found;
  }

  // Normalize user-typed input: strip control chars, trim, cap length.
  function cleanInput(v, max) {
    return cleanText(v, max || 200).trim();
  }

  // Sanitize the whole extracted object. Returns a new object; never mutates input.
  // flags: array that receives { path, kinds } for each suspicious string.
  function sanitizePageData(value, flags, path) {
    flags = flags || [];
    path = path || '';
    if (typeof value === 'string') {
      var cleaned = cleanText(value);
      var kinds = scanSuspicious(cleaned);
      if (kinds.length) flags.push({ path: path, kinds: kinds });
      return cleaned;
    }
    if (Array.isArray(value)) {
      return value.map(function (item, i) {
        return sanitizePageData(item, flags, path + '[' + i + ']');
      });
    }
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        out[key] = sanitizePageData(value[key], flags, path ? path + '.' + key : key);
      });
      return out;
    }
    return value;
  }

  // Human-readable label for a flag category.
  var KIND_LABELS = {
    'script-tag': 'script tag',
    'embedded-element': 'embedded element',
    'event-handler': 'event handler',
    'javascript-uri': 'javascript: URI',
    'data-uri': 'data: URI',
    'eval-or-function': 'eval / Function call',
    'base64-decoder': 'base64 decoder call',
    'base64-blob': 'base64-like blob',
    'char-code-encoding': 'encoded characters',
    'template-expression': 'template expression',
    'command-substitution': 'command substitution',
    'shell-command': 'shell command',
    'shell-chaining': 'shell chaining',
    'bidi-control': 'bidi control character',
    'zero-width-char': 'zero-width character'
  };

  function describeFlags(flags) {
    var kinds = {};
    flags.forEach(function (f) {
      f.kinds.forEach(function (k) { kinds[k] = (kinds[k] || 0) + 1; });
    });
    return Object.keys(kinds).map(function (k) {
      return (KIND_LABELS[k] || k) + (kinds[k] > 1 ? ' (' + kinds[k] + ')' : '');
    });
  }

  window.SecurityLayer = {
    escHtml: escHtml,
    safeHttpUrl: safeHttpUrl,
    cleanText: cleanText,
    cleanInput: cleanInput,
    scanSuspicious: scanSuspicious,
    sanitizePageData: sanitizePageData,
    describeFlags: describeFlags
  };

  // Global aliases used by popup.js templates.
  window.escHtml = escHtml;
  window.safeHttpUrl = safeHttpUrl;
})();
