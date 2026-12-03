let currentTabId = null;
let currentTabUrl = '';

// Escape text before placing it in innerHTML. Page-controlled values must never be interpolated raw.
function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Only http(s) URLs may be rendered as links or used for navigation. Returns '' otherwise.
function safeHttpUrl(u) {
  try {
    const parsed = new URL(String(u || ''));
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
  } catch (e) {
    return '';
  }
}

function getLanguageName(code) {
  if (!code) return '';
  const lower = code.toLowerCase().trim();
  if (lower === 'x-default') return 'Default / Fallback';
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    const name = dn.of(lower);
    if (name && name.toLowerCase() !== lower) return name;
  } catch (e) {
    try {
      const base = lower.split(/[-_]/)[0];
      const dn = new Intl.DisplayNames(['en'], { type: 'language' });
      return dn.of(base) || code.toUpperCase();
    } catch (err) { }
  }
  return code.toUpperCase();
}

document.addEventListener('DOMContentLoaded', async () => {
  // Tab switching
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      tabBtns.forEach(b => b.setAttribute('aria-selected', 'false'));
      tabBtns.forEach(b => b.setAttribute('tabindex', '-1'));
      tabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      btn.setAttribute('tabindex', '0');
      const targetId = btn.getAttribute('data-target');
      const targetEl = document.getElementById(targetId);
      if (targetEl) targetEl.classList.add('active');
    });
  });
  document.querySelector('.tabs')?.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(tabBtns);
    const activeIndex = buttons.indexOf(document.activeElement);
    if (activeIndex === -1) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
        : (activeIndex + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[nextIndex].focus();
    buttons[nextIndex].click();
  });

  // Language selector change
  const langSelector = document.getElementById('lang-selector');
  if (langSelector) {
    langSelector.addEventListener('change', async (event) => {
      const newUrl = safeHttpUrl(event.target.value);
      if (newUrl && newUrl !== currentTabUrl) {
        if (currentTabId) {
          await chrome.tabs.update(currentTabId, { url: newUrl });
        } else {
          await chrome.tabs.update({ url: newUrl });
        }
      }
    });
  }

  // Export report
  const exportBtn = document.getElementById('export-html');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => exportReport());
  }

  // Easter Egg (Ctrl+G / Cmd+G)
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'g') {
      e.preventDefault();
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'triangle';
        const now = audioCtx.currentTime;
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(880, now + 0.1);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } catch (err) { }
      const header = document.querySelector('header');
      if (header) {
        header.style.transition = 'background 0.1s';
        const colors = ['#4b00ff', '#ff0000', '#ffcc00', '#00aa00', '#0000ff'];
        let i = 0;
        const flash = setInterval(() => {
          header.style.background = colors[i % colors.length];
          i++;
          if (i >= 10) { clearInterval(flash); header.style.background = '#1e064b'; }
        }, 80);
      }
    }
  });

  // Run analysis on active tab
  await runAnalysis();
});

async function runAnalysis() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;

    currentTabId = tab.id;
    currentTabUrl = tab.url || '';

    // Check if the tab is an internal or restricted browser page
    const isHttpUrl = tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'));
    const isRestrictedUrl = !isHttpUrl || (tab.url && (
      tab.url.startsWith('chrome://') ||
      tab.url.startsWith('edge://') ||
      tab.url.startsWith('about:') ||
      tab.url.startsWith('chrome-extension://') ||
      tab.url.startsWith('devtools://') ||
      tab.url.startsWith('view-source:') ||
      tab.url.includes('chromewebstore.google.com') ||
      tab.url.includes('chrome.google.com/webstore')
    ));

    if (isRestrictedUrl) {
      const oc = document.getElementById('overview-content');
      if (oc) oc.style.display = 'none';
      const skel = document.getElementById('loading-skel');
      if (skel) {
        skel.style.display = 'block';
        skel.innerHTML = `
          <div style="padding: 40px 20px; text-align: center; color: #1e064b;">
            <div style="font-size: 2.5rem; margin-bottom: 12px;">🌐</div>
            <div style="font-weight: 700; font-size: 1.05rem; margin-bottom: 8px;">Ready to Analyze</div>
            <div style="font-size: 0.84rem; color: #666; line-height: 1.5; max-width: 340px; margin: 0 auto;">
              Navigate to any live website (e.g., <strong>docusign.com</strong>, <strong>google.com</strong>) to inspect its SEO, AEO signals, keywords, and hreflang alternates.
            </div>
          </div>
        `;
      }
      const lBar = document.getElementById('loading-bar');
      if (lBar) lBar.style.display = 'none';
      return;
    }

    showLoadingState();

    let injectionResults;
    try {
      injectionResults = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractSEOData,
      });
    } catch (scriptErr) {
      const oc = document.getElementById('overview-content');
      if (oc) oc.style.display = 'none';
      const skel = document.getElementById('loading-skel');
      if (skel) {
        skel.style.display = 'block';
        skel.innerHTML = `
          <div style="padding: 30px 16px; text-align: center; color: #1e064b;">
            <div style="font-size: 2rem; margin-bottom: 8px;">ℹ️</div>
            <div style="font-weight: 700; font-size: 0.95rem; margin-bottom: 6px;">Page Not Ready for Analysis</div>
            <div style="font-size: 0.8rem; color: #777; line-height: 1.4;">
              Please reload the tab or ensure the page has completely finished loading.
            </div>
          </div>
        `;
      }
      const lBar = document.getElementById('loading-bar');
      if (lBar) lBar.style.display = 'none';
      return;
    }

    if (!injectionResults || !injectionResults[0] || !injectionResults[0].result) {
      const oc = document.getElementById('overview-content');
      if (oc) oc.style.display = 'none';
      const skel = document.getElementById('loading-skel');
      if (skel) {
        skel.style.display = 'block';
        skel.innerHTML = `
          <div style="padding: 24px 16px; text-align: center; color: #1e064b;">
            <div style="font-weight: 700; font-size: 0.95rem; margin-bottom: 6px;">No Data Retrieved</div>
            <div style="font-size: 0.8rem; color: #777;">Please refresh the page and try again.</div>
          </div>
        `;
      }
      const lBar = document.getElementById('loading-bar');
      if (lBar) lBar.style.display = 'none';
      return;
    }

    displayData(injectionResults[0].result);
  } catch (err) {
    console.error('Failed to analyze the active tab.', err);
    const skel = document.getElementById('loading-skel');
    if (skel) {
      skel.style.display = 'block';
      skel.innerHTML = `
        <div class="layout-card" role="alert">
          <strong>Analysis could not be completed</strong>
          <p class="score-method-note">Reload the page and try again. Some browser pages cannot be analyzed.</p>
        </div>
      `;
    }
    document.getElementById('loading-bar')?.remove();
  }
}

function showLoadingState() {
  if (!document.getElementById('loading-bar')) {
    const bar = document.createElement('div');
    bar.id = 'loading-bar';
    bar.className = 'loading-bar';
    document.querySelector('header')?.appendChild(bar);
  }
  const oc = document.getElementById('overview-content');
  if (oc) oc.style.display = 'none';
  const skel = document.getElementById('loading-skel');
  if (skel) {
    skel.style.display = 'block';
    skel.innerHTML = `
      <div class="skel-card">
        <div class="skel skel-line" style="width:28%; margin-bottom:10px;"></div>
        <div class="skel skel-box"></div>
      </div>
      <div class="skel-card">
        <div class="skel skel-line" style="width:38%; margin-bottom:10px;"></div>
        <div class="skel skel-box"></div>
      </div>
      <div class="skel-card">
        <div class="skel skel-line" style="width:22%; margin-bottom:8px;"></div>
        <div class="skel skel-line" style="width:75%;"></div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div class="skel-card"><div class="skel skel-box"></div></div>
        <div class="skel-card"><div class="skel skel-box"></div></div>
      </div>
    `;
  }
}

// Injected into host page context
function extractSEOData() {
  const data = {};

  data.url = window.location.href;
  data.hostname = window.location.hostname;
  data.title = document.title || "";

  // Multi-source locale detection
  const htmlEl = document.documentElement;
  const htmlLang = (htmlEl.getAttribute('lang') || htmlEl.lang || '').trim();
  const bodyEl = document.body;
  const bodyLang = bodyEl ? (bodyEl.getAttribute('lang') || bodyEl.lang || '').trim() : '';
  const metaContentLang = document.querySelector('meta[http-equiv="content-language" i]')?.getAttribute('content')?.trim() || '';
  const metaLang = document.querySelector('meta[name="language" i]')?.getAttribute('content')?.trim() || '';
  const ogLocaleMeta = document.querySelector('meta[property="og:locale" i]')?.getAttribute('content')?.trim() || '';
  const ogLocale = ogLocaleMeta ? ogLocaleMeta.replace('_', '-') : '';

  // URL path locale detection: e.g. /en/, /en-us/, /es-es/, /pt-br/, /de/
  let urlLocale = '';
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  if (pathParts.length > 0) {
    const candidate = pathParts[0];
    if (/^[a-z]{2}(?:[-_][a-z]{2,4})?$/i.test(candidate)) {
      urlLocale = candidate.replace('_', '-');
    }
  }

  let detectedLocale = htmlLang || metaContentLang || metaLang || ogLocale || bodyLang || urlLocale || '';
  let localeSource = '';
  if (htmlLang) localeSource = 'html[lang]';
  else if (metaContentLang) localeSource = 'meta[http-equiv="content-language"]';
  else if (metaLang) localeSource = 'meta[name="language"]';
  else if (ogLocale) localeSource = 'meta[property="og:locale"]';
  else if (bodyLang) localeSource = 'body[lang]';
  else if (urlLocale) localeSource = 'URL path';

  data.lang = detectedLocale;
  data.localeSource = localeSource;

  const descMeta = document.querySelector('meta[name="description" i]');
  data.description = descMeta ? descMeta.getAttribute('content') : "";

  const kwMeta = document.querySelector('meta[name="keywords" i]');
  data.metaKeywords = kwMeta ? (kwMeta.getAttribute('content') || "") : "";

  const canonicalLink = document.querySelector('link[rel="canonical" i]');
  data.canonical = canonicalLink ? canonicalLink.getAttribute('href') : "Missing";

  const robotsMeta = document.querySelector('meta[name="robots" i]');
  data.robots = robotsMeta ? robotsMeta.getAttribute('content') : "Missing";

  const headings = document.querySelectorAll('h1, h2, h3');
  data.headings = Array.from(headings).map(h => ({
    tag: h.tagName,
    text: h.innerText.trim()
  })).filter(h => h.text !== "");

  // Fast & safe keyword extraction (no full DOM cloning)
  let cleanBodyText = '';
  try {
    cleanBodyText = (document.body ? document.body.innerText : '') || '';
    if (cleanBodyText.length > 50000) {
      cleanBodyText = cleanBodyText.slice(0, 50000);
    }
  } catch (e) {
    cleanBodyText = '';
  }

  data.bodyTextSample = cleanBodyText.slice(0, 10000);

  const stopWords = new Set([
    'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with', 'he', 'as', 'you', 'do', 'at', 'this',
    'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what',
    'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know',
    'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come',
    'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because',
    'any', 'these', 'give', 'day', 'most', 'us', 'is', 'are', 'was', 'were', 'been', 'has', 'had', 'did', 'does', 'done', 'being', 'having',
    'de', 'la', 'el', 'en', 'y', 'que', 'los', 'del', 'las', 'por', 'un', 'para', 'con', 'no', 'una', 'su', 'al', 'lo', 'como', 'mas', 'pero',
    'sus', 'le', 'ya', 'o', 'este', 'si', 'porque', 'esta', 'son', 'entre', 'está', 'cuando', 'muy', 'sin', 'sobre', 'tambien', 'me', 'hasta',
    'hay', 'donde', 'quien', 'desde', 'todo', 'nos', 'durante', 'todos', 'uno', 'les', 'ni', 'contra', 'otros', 'ese', 'eso', 'ante', 'ellos',
    'und', 'der', 'die', 'das', 'von', 'mit', 'zu', 'im', 'ist', 'fur', 'den', 'dem', 'des', 'et', 'du', 'pour', 'avec', 'sur', 'dans', 'par'
  ]);

  const allWords = cleanBodyText.toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const totalWords = allWords.length;
  const first100Words = allWords.slice(0, 100).join(' ');

  const titleLower = (data.title || '').toLowerCase();
  const descLower = (data.description || '').toLowerCase();
  const h1Texts = Array.from(headings).filter(h => h.tagName === 'H1').map(h => (h.innerText || '').toLowerCase());
  const allHeadingTexts = Array.from(headings).map(h => (h.innerText || '').toLowerCase());
  const urlLower = (window.location.href || '').toLowerCase();

  function buildKeywordAssessment(term, count) {
    const t = term.toLowerCase().trim();
    const tSlug = t.replace(/\s+/g, '-');
    return {
      word: term,
      count: count,
      density: totalWords > 0 ? parseFloat(((count / totalWords) * 100).toFixed(2)) : 0,
      inTitle: titleLower.includes(t),
      inDesc: descLower.includes(t),
      inH1: h1Texts.some(h => h.includes(t)),
      inHeadings: allHeadingTexts.some(h => h.includes(t)),
      inUrl: urlLower.includes(t) || urlLower.includes(tSlug),
      inFirst100: first100Words.includes(t)
    };
  }

  // 1-Grams
  const singleCounts = {};
  allWords.forEach(w => {
    if (w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w)) {
      singleCounts[w] = (singleCounts[w] || 0) + 1;
    }
  });

  // 2-Grams & 3-Grams
  const bigramCounts = {};
  const trigramCounts = {};
  for (let i = 0; i < allWords.length - 1; i++) {
    const w1 = allWords[i];
    const w2 = allWords[i + 1];
    if (w1.length >= 3 && w2.length >= 3 && !stopWords.has(w1) && !stopWords.has(w2) && !/^\d+$/.test(w1) && !/^\d+$/.test(w2)) {
      const bg = w1 + ' ' + w2;
      bigramCounts[bg] = (bigramCounts[bg] || 0) + 1;

      if (i < allWords.length - 2) {
        const w3 = allWords[i + 2];
        if (w3.length >= 3 && !stopWords.has(w3) && !/^\d+$/.test(w3)) {
          const tg = bg + ' ' + w3;
          trigramCounts[tg] = (trigramCounts[tg] || 0) + 1;
        }
      }
    }
  }

  const topSingles = Object.entries(singleCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([w, c]) => buildKeywordAssessment(w, c));

  const topBigrams = Object.entries(bigramCounts)
    .sort((a, b) => b[1] - a[1])
    .filter(([bg, c]) => c >= 2 || totalWords < 200)
    .slice(0, 25)
    .map(([bg, c]) => buildKeywordAssessment(bg, c));

  const topTrigrams = Object.entries(trigramCounts)
    .sort((a, b) => b[1] - a[1])
    .filter(([tg, c]) => c >= 2 || totalWords < 300)
    .slice(0, 20)
    .map(([tg, c]) => buildKeywordAssessment(tg, c));

  // Meta keywords
  const metaKwsParsed = (data.metaKeywords || '')
    .split(/[,;]/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(kw => {
      const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let count = 0;
      try {
        const reg = new RegExp('\\b' + esc + '\\b', 'gi');
        count = (cleanBodyText.match(reg) || []).length;
      } catch (e) { }
      return buildKeywordAssessment(kw, count);
    });

  data.keywordsData = {
    totalWords,
    uniqueWords: Object.keys(singleCounts).length,
    metaCount: metaKwsParsed.length,
    topSingles,
    topBigrams,
    topTrigrams,
    metaKwsParsed,
    first100Words
  };

  const links = document.querySelectorAll('a[href]');
  const uniqueLinks = new Set();
  const internalLinks = [];
  let labeledInternalLinks = 0;
  let descriptiveInternalLinks = 0;
  let internal = 0;
  let external = 0;

  links.forEach(a => {
    const href = a.getAttribute('href');
    if (!href) return;
    uniqueLinks.add(href);

    if (href.startsWith('/') || href.startsWith('#') || a.hostname === data.hostname) {
      internal++;
      internalLinks.push(a);
      const label = (a.innerText || a.getAttribute('aria-label') || a.getAttribute('title') || '').trim();
      if (label) labeledInternalLinks++;
      if (label && !/^(?:click here|here|read more|learn more|more)$/i.test(label)) {
        descriptiveInternalLinks++;
      }
    } else {
      external++;
    }
  });

  data.links = {
    total: links.length,
    unique: uniqueLinks.size,
    internal: internal,
    external: external,
    labeledInternal: labeledInternalLinks,
    descriptiveInternal: descriptiveInternalLinks,
    internalCount: internalLinks.length
  };

  const imgs = document.querySelectorAll('img');
  data.images = { total: imgs.length, noAlt: 0, noTitle: 0 };
  imgs.forEach(img => {
    if (!img.hasAttribute('alt') || img.getAttribute('alt').trim() === '') data.images.noAlt++;
    if (!img.hasAttribute('title') || img.getAttribute('title').trim() === '') data.images.noTitle++;
  });

  const ogTitleMeta = document.querySelector('meta[property="og:title" i]');
  data.ogTitle = ogTitleMeta ? ogTitleMeta.getAttribute('content') : "Missing";

  const ogDescMeta = document.querySelector('meta[property="og:description" i]');
  data.ogDescription = ogDescMeta ? ogDescMeta.getAttribute('content') : "Missing";

  const ogImageMeta = document.querySelector('meta[property="og:image" i]');
  data.ogImage = ogImageMeta ? ogImageMeta.getAttribute('content') : "Missing";

  const altLinks = document.querySelectorAll('link[rel*="alternate" i]');
  data.languages = [];
  altLinks.forEach(el => {
    const lang = el.getAttribute('hreflang') || el.getAttribute('hrefLang');
    const rawHref = el.getAttribute('href');
    if (lang && (rawHref || el.href)) {
      let resolvedHref = el.href;
      if (!resolvedHref && rawHref) {
        try {
          resolvedHref = new URL(rawHref, window.location.href).href;
        } catch (e) {
          resolvedHref = rawHref;
        }
      }
      data.languages.push({
        lang: lang.trim(),
        href: (resolvedHref || rawHref).trim()
      });
    }
  });

  // If locale was not detected yet, check if any alternate href matches current page URL
  if (!data.lang && data.languages.length > 0) {
    const currentNorm = (window.location.origin + window.location.pathname).toLowerCase().replace(/\/+$/, '');
    const matchingAlt = data.languages.find(item => {
      try {
        const u = new URL(item.href);
        return (u.origin + u.pathname).toLowerCase().replace(/\/+$/, '') === currentNorm;
      } catch (e) {
        return false;
      }
    });
    if (matchingAlt && matchingAlt.lang && matchingAlt.lang.toLowerCase() !== 'x-default') {
      data.lang = matchingAlt.lang;
      data.localeSource = 'matching hreflang';
    }
  }

  // Fallback if still empty: navigator.language
  if (!data.lang && navigator.language) {
    data.lang = navigator.language.trim();
    data.localeSource = 'browser navigator.language';
  }

  data.schemas = [];
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  scripts.forEach(script => {
    try {
      const json = JSON.parse(script.innerText);
      const extractTypes = (obj) => {
        if (!obj) return;
        if (obj['@type']) {
          if (Array.isArray(obj['@type'])) {
            data.schemas.push(...obj['@type']);
          } else {
            data.schemas.push(obj['@type']);
          }
        }
      };
      if (Array.isArray(json)) json.forEach(extractTypes);
      else if (json['@graph']) json['@graph'].forEach(extractTypes);
      else extractTypes(json);
    } catch (e) { }
  });
  data.schemas = [...new Set(data.schemas)];

  const safeRobotsContent = (robotsMeta?.getAttribute('content') || '').toLowerCase();
  const hasNoIndex = /(?:^|[\s,])noindex(?:$|[\s,])/.test(safeRobotsContent);
  const hasNoFollow = /(?:^|[\s,])nofollow(?:$|[\s,])/.test(safeRobotsContent);
  const descriptionText = (data.description || '').trim();
  const titleText = (data.title || '').trim();
  const headingLevels = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    .map(heading => Number(heading.tagName.slice(1)));
  const hasHeadingLevelSkips = headingLevels.every((level, index) =>
    index === 0 || level <= headingLevels[index - 1] + 1
  );
  const allImagesHaveAlt = data.images.total === 0 || data.images.noAlt === 0;
  const viewportMeta = document.querySelector('meta[name="viewport" i]');

  const seoCategories = [
    {
      name: 'Metadata', checks: [
        { label: 'Page title present', pass: titleText.length > 0 },
        { label: 'Title is 60 characters or fewer', pass: titleText.length > 0 && titleText.length <= 60 },
        { label: 'Meta description present', pass: descriptionText.length > 0 },
        { label: 'Description is 160 characters or fewer', pass: descriptionText.length > 0 && descriptionText.length <= 160 },
        { label: 'Canonical URL declared', pass: data.canonical !== 'Missing' }
      ]
    },
    {
      name: 'Technical signals', checks: [
        { label: 'No noindex directive', pass: !hasNoIndex },
        { label: 'No nofollow directive', pass: !hasNoFollow },
        { label: 'Page uses HTTPS', pass: window.location.protocol === 'https:' },
        { label: 'HTML language declared', pass: !!htmlLang },
        { label: 'Viewport meta tag present', pass: !!viewportMeta }
      ]
    },
    {
      name: 'Content structure', checks: [
        { label: 'Exactly one H1 heading', pass: document.querySelectorAll('h1').length === 1 },
        { label: 'H2 headings present', pass: document.querySelectorAll('h2').length > 0 },
        { label: 'Heading levels do not skip', pass: hasHeadingLevelSkips },
        { label: 'Main or article landmark present', pass: !!document.querySelector('main, article, [role="main"]') },
        { label: '300+ visible words (content-depth heuristic)', pass: totalWords >= 300 }
      ]
    },
    {
      name: 'Internal links', checks: [
        { label: 'Internal links present', pass: internalLinks.length > 0 },
        { label: 'Internal links have text or accessible labels', pass: internalLinks.length > 0 && labeledInternalLinks === internalLinks.length },
        { label: 'At least one descriptive internal link', pass: descriptiveInternalLinks > 0 },
        { label: 'Links point to unique destinations', pass: uniqueLinks.size > 0 },
        { label: 'Page contains navigable links', pass: links.length > 0 }
      ]
    },
    {
      name: 'Images and sharing', checks: [
        { label: 'Images have non-empty alt text (or none are used)', pass: allImagesHaveAlt },
        { label: 'Open Graph title present', pass: data.ogTitle !== 'Missing' && !!data.ogTitle },
        { label: 'Open Graph description present', pass: data.ogDescription !== 'Missing' && !!data.ogDescription },
        { label: 'Open Graph image present', pass: data.ogImage !== 'Missing' && !!data.ogImage },
        { label: 'Structured data present', pass: scripts.length > 0 }
      ]
    }
  ];

  data.seo = { categories: seoCategories, score: 0 };
  seoCategories.forEach(category => {
    category.score = category.checks.filter(check => check.pass).length * 4;
    data.seo.score += category.score;
  });

  // AEO Score (5 categories, 5 checks each, 4pts per check = 20 pts per category)
  const safeDescContent = descMeta?.getAttribute('content') || '';

  const aeoCategories = [
    {
      name: 'AI Access', checks: [
        { label: 'llms.txt link detected', pass: Array.from(document.querySelectorAll('a[href], link[href]')).some(el => /(?:^|\/)llms\.txt(?:$|[?#])/i.test(el.getAttribute('href') || '')) },
        { label: 'No noindex directive', pass: !hasNoIndex },
        { label: 'No nofollow directive', pass: !hasNoFollow },
        { label: 'Sitemap link detected', pass: !!document.querySelector('link[rel~="sitemap" i]') || Array.from(document.querySelectorAll('a[href], link[href]')).some(el => /sitemap(?:\.xml)?(?:$|[?#])/i.test(el.getAttribute('href') || '')) },
        { label: 'Meta description present', pass: safeDescContent.trim().length > 0 }
      ]
    },
    {
      name: 'Content Structure', checks: [
        { label: 'H1 present', pass: !!document.querySelector('h1') },
        { label: 'H2+ hierarchy', pass: !!document.querySelector('h2') },
        { label: '3+ paragraphs', pass: document.querySelectorAll('p').length >= 3 },
        { label: '300+ words', pass: totalWords >= 300 },
        { label: 'Semantic tags', pass: !!document.querySelector('article, section, nav') }
      ]
    },
    {
      name: 'Schema Presence', checks: [
        { label: 'JSON-LD present', pass: scripts.length > 0 },
        { label: '2+ schema types', pass: data.schemas.length >= 2 },
        { label: 'Article/Blog', pass: data.schemas.some(s => s.includes('Article') || s.includes('Blog')) },
        { label: 'Org/Person', pass: data.schemas.some(s => s.includes('Organization') || s.includes('Person')) },
        { label: 'FAQ/Product', pass: data.schemas.some(s => s.includes('FAQ') || s.includes('Product')) }
      ]
    },
    {
      name: 'Meta Quality', checks: [
        { label: 'Title present', pass: !!data.title },
        { label: 'Title <60 chars', pass: !!data.title && data.title.length <= 60 },
        { label: 'Meta desc', pass: !!data.description },
        { label: 'Desc <160 chars', pass: !!data.description && data.description.length <= 160 },
        { label: 'Canonical', pass: data.canonical !== 'Missing' }
      ]
    },
    {
      name: 'Citability', checks: [
        { label: '300+ words', pass: totalWords >= 300 },
        { label: '3+ headings', pass: document.querySelectorAll('h1, h2, h3').length >= 3 },
        { label: 'Meta description', pass: !!data.description },
        { label: 'Structured data', pass: data.schemas.length > 0 },
        { label: '5+ paragraphs', pass: document.querySelectorAll('p').length >= 5 }
      ]
    }
  ];

  data.aeo = { categories: aeoCategories, score: 0 };
  aeoCategories.forEach(cat => {
    const passed = cat.checks.filter(c => c.pass).length;
    cat.score = passed * 4;
    data.aeo.score += cat.score;
  });

  return data;
}

function displayData(data) {
  // Locale codes are restricted to a safe charset; alternates keep only http(s) URLs.
  data.lang = String(data.lang || '').replace(/[^A-Za-z0-9_-]/g, '');
  data.languages = (data.languages || [])
    .map((l) => ({ lang: String(l.lang || '').replace(/[^A-Za-z0-9_-]/g, ''), href: safeHttpUrl(l.href) }))
    .filter((l) => l.lang && l.href);
  // Remove loading states
  document.getElementById('loading-bar')?.remove();
  const skel = document.getElementById('loading-skel');
  if (skel) skel.remove();
  const oc = document.getElementById('overview-content');
  if (oc) oc.style.display = '';

  // Overview Tab
  document.getElementById('title').textContent = data.title || "Missing";
  document.getElementById('description').textContent = data.description || "Missing";
  document.getElementById('canonical').innerHTML = data.canonical !== "Missing" ? `<span class="value">${escHtml(data.canonical)}</span>` : `<span class="missing">Missing</span>`;
  document.getElementById('robots').innerHTML = data.robots !== "Missing" ? `<span class="success">${escHtml(data.robots)}</span>` : `<span class="missing">Missing</span>`;

  const titleCountEl = document.getElementById('title-count');
  if (data.title) {
    titleCountEl.textContent = `${data.title.length} chars`;
    if (data.title.length > 60) titleCountEl.classList.add('warning');
    else titleCountEl.classList.remove('warning');
  }

  const descCountEl = document.getElementById('desc-count');
  if (data.description) {
    descCountEl.textContent = `${data.description.length} chars`;
    if (data.description.length > 160) descCountEl.classList.add('warning');
    else descCountEl.classList.remove('warning');
  }

  const schemaContainer = document.getElementById('schema-overview-container');
  if (data.schemas && data.schemas.length > 0) {
    let badges = data.schemas.map(type => `<span style="background:#e8e4ff; color:#4b00ff; padding:4px 8px; border-radius:4px; font-size:0.75rem; font-weight:600; margin-right:6px; display:inline-block; margin-top:6px;">${escHtml(type)}</span>`).join('');
    schemaContainer.innerHTML = `
      <div class="layout-card">
        <span class="label">Detected Schemas</span>
        <div>${badges}</div>
      </div>
    `;
  } else {
    schemaContainer.innerHTML = '';
  }

  // Keywords Tab
  renderKeywordsData(data);

  // Headings Tab
  const headingsContainer = document.getElementById('headings-container');
  if (data.headings && data.headings.length > 0) {
    let headingsHtml = '';
    data.headings.forEach(h => {
      headingsHtml += `
        <div class="heading-row indent-${escHtml(h.tag)}">
          <div class="h-badge">&lt;${escHtml(h.tag)}&gt;</div>
          <div class="h-text">${escHtml(h.text)}</div>
        </div>
      `;
    });
    headingsContainer.innerHTML = headingsHtml;
  } else {
    headingsContainer.innerHTML = '<span class="missing">No H1, H2, or H3 tags found.</span>';
  }

  // Links Tab
  document.getElementById('link-total').textContent = data.links.total;
  document.getElementById('link-unique').textContent = data.links.unique;
  document.getElementById('link-internal').textContent = data.links.internal;
  document.getElementById('link-external').textContent = data.links.external;

  // Images Tab
  document.getElementById('img-total').textContent = data.images.total;
  document.getElementById('img-no-alt').textContent = data.images.noAlt;
  document.getElementById('img-no-title').textContent = data.images.noTitle;

  if (data.images.noAlt === 0 && data.images.total > 0) document.getElementById('img-no-alt').style.color = '#00c853';
  if (data.images.noTitle === 0 && data.images.total > 0) document.getElementById('img-no-title').style.color = '#00c853';

  // Social Tab
  document.getElementById('og-title').textContent = data.ogTitle;
  document.getElementById('og-description').textContent = data.ogDescription;
  const imgContainer = document.getElementById('og-image-container');
  if (data.ogImage !== "Missing") {
    imgContainer.innerHTML = `<div class="value-box" style="margin-bottom: 5px; font-size: 0.75rem; word-break: break-all;">${escHtml(data.ogImage)}</div><span style="font-size:0.7rem; color:#888;">Preview not loaded: the extension does not fetch external images.</span>`;
  } else {
    imgContainer.innerHTML = '<span class="missing">Missing</span>';
  }

  // Languages Tab & Header Locale Dropdown
  const langContainer = document.getElementById('languages-container');
  const langSelector = document.getElementById('lang-selector');
  const localeDetailContainer = document.getElementById('locale-detail-container');
  const hreflangCountEl = document.getElementById('hreflang-count');

  const currentLocale = (data.lang || '').trim();
  const displayCurrentLocale = currentLocale ? currentLocale.toUpperCase() : 'N/A';
  const humanCurrentLocale = currentLocale ? getLanguageName(currentLocale) : '';

  // Populate Locale Detail in Languages tab
  if (localeDetailContainer) {
    if (currentLocale) {
      const srcBadge = data.localeSource ? `<span style="font-size:0.7rem; color:#888; margin-top:2px; display:block;">Source: ${escHtml(data.localeSource)}</span>` : '';
      localeDetailContainer.innerHTML = `
        <div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span style="background:#e8e4ff; color:#4b00ff; padding:3px 8px; border-radius:5px; font-weight:700; font-size:0.8rem;">
              ${displayCurrentLocale}
            </span>
            <span style="font-size:0.75rem; font-weight:600; color:#1e064b;">${escHtml(humanCurrentLocale)}</span>
          </div>
          ${srcBadge}
        </div>
      `;
    } else {
      localeDetailContainer.innerHTML = '<span class="missing">No locale specified in HTML lang, meta tags, or URL path.</span>';
    }
  }

  // URL normalization helper for accurate comparison
  const normalizeUrl = (u) => {
    try {
      const parsed = new URL(u);
      return (parsed.origin + parsed.pathname).toLowerCase().replace(/\/+$/, '');
    } catch (e) {
      return (u || '').toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
    }
  };

  const currentUrlNorm = normalizeUrl(data.url);
  langSelector.innerHTML = '';

  const hasLanguages = data.languages && data.languages.length > 0;
  if (hreflangCountEl) {
    hreflangCountEl.textContent = hasLanguages ? `${data.languages.length} tag${data.languages.length === 1 ? '' : 's'}` : '0 tags';
  }

  // Find current language index in hreflang alternates
  let matchedIndex = -1;
  if (hasLanguages) {
    // 1. Try URL match
    matchedIndex = data.languages.findIndex(item => normalizeUrl(item.href) === currentUrlNorm);

    // 2. If no URL match, try exact locale match
    if (matchedIndex === -1 && currentLocale) {
      matchedIndex = data.languages.findIndex(item => item.lang.toLowerCase() === currentLocale.toLowerCase());
    }

    // 3. If still no match, try language prefix match (e.g. en vs en-us)
    if (matchedIndex === -1 && currentLocale) {
      const prefix = currentLocale.toLowerCase().split(/[-_]/)[0];
      matchedIndex = data.languages.findIndex(item => item.lang.toLowerCase().split(/[-_]/)[0] === prefix);
    }
  }

  // Self-Reference and x-default audit
  const selfRefAudit = document.getElementById('self-ref-audit');
  if (selfRefAudit) {
    if (!hasLanguages) {
      selfRefAudit.innerHTML = '<span style="color:#888; font-size:0.75rem;">No alternate tags</span>';
    } else {
      const hasSelfRef = (matchedIndex !== -1);
      const hasXDefault = data.languages.some(item => item.lang.toLowerCase() === 'x-default');
      const selfRefHtml = hasSelfRef
        ? '<span class="success">✓ Self-Referenced</span>'
        : '<span class="missing">⚠ Missing Self-Ref</span>';
      const xDefaultHtml = hasXDefault
        ? '<span class="badge-default">x-default ✓</span>'
        : '<span style="color:#888; font-size:0.7rem;">(No x-default)</span>';
      selfRefAudit.innerHTML = `<div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px; margin-top:2px;">${selfRefHtml} ${xDefaultHtml}</div>`;
    }
  }

  // Search filter and Copy All functionality
  const filterWrapper = document.getElementById('hreflang-filter-wrapper');
  const filterInput = document.getElementById('hreflang-filter');
  if (filterWrapper) {
    filterWrapper.style.display = (hasLanguages && data.languages.length > 2) ? 'block' : 'none';
  }
  if (filterInput) {
    filterInput.value = '';
    filterInput.oninput = () => {
      const q = filterInput.value.toLowerCase().trim();
      const cards = langContainer.querySelectorAll('.lang-item-card');
      cards.forEach(card => {
        const text = card.getAttribute('data-search') || '';
        card.style.display = text.toLowerCase().includes(q) ? '' : 'none';
      });
    };
  }

  const copyAllBtn = document.getElementById('copy-all-hreflangs');
  if (copyAllBtn) {
    copyAllBtn.style.display = hasLanguages ? 'inline-block' : 'none';
    copyAllBtn.onclick = async () => {
      if (!data.languages || data.languages.length === 0) return;
      const tsv = ['Language\tName\tURL', ...data.languages.map(item => `${item.lang}\t${getLanguageName(item.lang)}\t${item.href}`)].join('\n');
      await navigator.clipboard.writeText(tsv);
      const originalText = copyAllBtn.textContent;
      copyAllBtn.textContent = '✓ Copied!';
      copyAllBtn.style.background = '#00c853';
      copyAllBtn.style.color = '#ffffff';
      copyAllBtn.style.borderColor = '#00c853';
      setTimeout(() => {
        copyAllBtn.textContent = originalText;
        copyAllBtn.style.background = '';
        copyAllBtn.style.color = '';
        copyAllBtn.style.borderColor = '';
      }, 1500);
    };
  }

  // Populate Dropdown: Never leave empty!
  if (hasLanguages) {
    if (matchedIndex === -1) {
      const currentOpt = document.createElement('option');
      currentOpt.value = data.url;
      currentOpt.textContent = `🌐 ${displayCurrentLocale}`;
      currentOpt.selected = true;
      langSelector.appendChild(currentOpt);
    }

    data.languages.forEach((item, idx) => {
      const option = document.createElement('option');
      option.value = item.href;
      const langCode = item.lang.toUpperCase();
      const isCurrent = (idx === matchedIndex);

      option.textContent = isCurrent ? `🌐 ${langCode}` : langCode;
      if (isCurrent) {
        option.selected = true;
      }
      langSelector.appendChild(option);
    });

    langSelector.title = `Current Locale: ${displayCurrentLocale} (${data.languages.length} alternate${data.languages.length === 1 ? '' : 's'} available)`;

    // Render structured Cards in Languages tab
    let cardsHtml = '';
    data.languages.forEach((item, idx) => {
      const isCurrent = (idx === matchedIndex);
      const isDefault = item.lang.toLowerCase() === 'x-default';
      const langCode = item.lang.toUpperCase();
      const humanName = getLanguageName(item.lang);

      let badgeHtml = '';
      if (isCurrent) {
        badgeHtml += '<span class="badge-current">CURRENT</span>';
      }
      if (isDefault) {
        badgeHtml += '<span class="badge-default">FALLBACK</span>';
      }

      cardsHtml += `
        <div class="lang-item-card ${isCurrent ? 'is-current' : ''}" data-search="${langCode} ${humanName} ${escHtml(item.href)}">
          <div class="lang-item-header">
            <div class="lang-item-info">
              <span class="lang-tag-pill ${isDefault ? 'is-default' : ''}">${langCode}</span>
              <span class="lang-human-name">${humanName}</span>
              ${badgeHtml}
            </div>
            <div class="lang-item-actions">
              <button class="icon-btn copy-url-btn" data-url="${escHtml(item.href)}" title="Copy URL">Copy</button>
              <button class="icon-btn switch-tab-btn" data-url="${escHtml(item.href)}" title="Navigate active tab to this language">Open ↗</button>
            </div>
          </div>
          <div class="lang-item-url">
            <a href="${escHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escHtml(item.href)}</a>
          </div>
        </div>
      `;
    });
    langContainer.innerHTML = cardsHtml;

    // Attach click listeners to card buttons
    langContainer.querySelectorAll('.copy-url-btn').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const url = btn.dataset.url;
        await navigator.clipboard.writeText(url);
        const originalText = btn.textContent;
        btn.textContent = '✓';
        btn.style.color = '#00c853';
        btn.style.borderColor = '#00c853';
        setTimeout(() => {
          btn.textContent = originalText;
          btn.style.color = '';
          btn.style.borderColor = '';
        }, 1500);
      };
    });

    langContainer.querySelectorAll('.switch-tab-btn').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const url = safeHttpUrl(btn.dataset.url);
        if (!url) return;
        if (currentTabId) {
          await chrome.tabs.update(currentTabId, { url });
        } else {
          await chrome.tabs.update({ url });
        }
      };
    });
  } else {
    // No hreflang tags found on page: show detected locale in dropdown - never leave empty!
    const singleOpt = document.createElement('option');
    singleOpt.value = "";
    singleOpt.textContent = `🌐 ${displayCurrentLocale}`;
    singleOpt.selected = true;
    langSelector.appendChild(singleOpt);
    langSelector.title = `Current Locale: ${displayCurrentLocale} (No hreflang alternates on this page)`;

    langContainer.innerHTML = '<span class="missing">No language alternate tags (hreflang) found on this page.</span>';
  }

  renderScoreOverview('seo', data.seo.score);
  renderScoreOverview('aeo', data.aeo.score);
  renderScorecard('seo-categories', 'On-page SEO score', data.seo);
  renderScorecard('aeo-categories', 'AEO score', data.aeo);

  window._seoData = data;
}

function renderScoreOverview(type, score) {
  const value = document.getElementById(`${type}-overview-score`);
  const meter = document.getElementById(`${type}-overview-meter`);
  if (!value || !meter) return;
  value.textContent = `${score}/100`;
  value.style.color = score >= 80 ? '#008f39' : score >= 50 ? '#b45b00' : '#c5221f';
  meter.style.width = `${score}%`;
  meter.style.background = value.style.color;
  meter.parentElement.setAttribute('aria-valuenow', String(score));
}

function renderScorecard(containerId, title, scoreData) {
  const container = document.getElementById(containerId);
  if (!container || !scoreData?.categories) return;
  const totalColor = scoreData.score >= 80 ? '#008f39' : scoreData.score >= 50 ? '#b45b00' : '#c5221f';

  let html = `
    <div class="aeo-score-summary">
      <div class="aeo-score-label">${title}</div>
      <div class="aeo-score-big" style="color:${totalColor};">${scoreData.score}/100</div>
    </div>
  `;

  scoreData.categories.forEach((category, index) => {
    const color = category.score >= 16 ? '#008f39' : category.score >= 8 ? '#b45b00' : '#c5221f';
    const passed = category.checks.filter(check => check.pass).length;
    const checksId = `${containerId}-checks-${index}`;
    html += `
      <div class="aeo-category" data-idx="${index}">
        <button class="aeo-cat-header" type="button" aria-expanded="false" aria-controls="${checksId}">
          <span>
            <span class="aeo-cat-name">${category.name}</span>
            <span class="aeo-cat-sub">${passed}/5 checks passed</span>
          </span>
          <span class="aeo-cat-right">
            <span class="aeo-cat-score" style="color:${color};">${category.score}/20</span>
            <span class="aeo-chevron" style="color:${color};" aria-hidden="true">▶</span>
          </span>
        </button>
        <div class="aeo-progress" aria-hidden="true">
          <div class="aeo-progress-bar" style="width:0; background:${color};" data-w="${category.score * 5}"></div>
        </div>
        <div class="aeo-checks" id="${checksId}" aria-hidden="true">
          ${category.checks.map(check => `
            <div class="aeo-check-row">
              <span class="aeo-check-icon" style="color:${check.pass ? '#008f39' : '#c5221f'};" aria-hidden="true">
                ${check.pass ? '✓' : '✗'}
              </span>
              <span>${check.label}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
  container.querySelectorAll('.aeo-category').forEach(category => {
    const header = category.querySelector('.aeo-cat-header');
    const checks = category.querySelector('.aeo-checks');
    const progress = category.querySelector('.aeo-progress-bar');
    if (progress) progress.style.width = `${progress.dataset.w}%`;
    header?.addEventListener('click', () => {
      const isOpen = category.classList.toggle('open');
      header.setAttribute('aria-expanded', String(isOpen));
      checks?.setAttribute('aria-hidden', String(!isOpen));
    });
  });
}

function renderKeywordsData(data) {
  const kd = data.keywordsData;
  if (!kd) return;

  const totalWordsEl = document.getElementById('kw-total-words');
  const uniqueWordsEl = document.getElementById('kw-unique-words');
  const metaCountEl = document.getElementById('kw-meta-count');
  const listContainer = document.getElementById('keywords-list-container');
  const targetInput = document.getElementById('target-kw-input');
  const targetCheckBtn = document.getElementById('target-kw-check-btn');
  const targetResult = document.getElementById('target-kw-result');
  const tableFilter = document.getElementById('kw-table-filter');
  const toggleBtns = document.querySelectorAll('.kw-toggle-btn');

  if (totalWordsEl) totalWordsEl.textContent = kd.totalWords.toLocaleString();
  if (uniqueWordsEl) uniqueWordsEl.textContent = kd.uniqueWords.toLocaleString();
  if (metaCountEl) metaCountEl.textContent = kd.metaCount;

  let currentView = 'single';

  function getListForView(view) {
    if (view === 'phrases') return kd.topBigrams || [];
    if (view === 'trigrams') return kd.topTrigrams || [];
    if (view === 'meta') return kd.metaKwsParsed || [];
    return kd.topSingles || [];
  }

  function renderList() {
    if (!listContainer) return;
    const items = getListForView(currentView);
    if (!items || items.length === 0) {
      const emptyMsg = currentView === 'meta'
        ? 'No <meta name="keywords"> tag found on this page.'
        : 'No keywords detected in this category.';
      listContainer.innerHTML = `<div style="padding:16px; text-align:center; color:#888; font-size:0.8rem;">${emptyMsg}</div>`;
      return;
    }

    let html = '';
    items.forEach(item => {
      html += `
        <div class="kw-row" data-search="${escHtml(item.word.toLowerCase())}">
          <div class="kw-main">
            <span class="kw-word">${escHtml(item.word)}</span>
            <div class="kw-badges">
              <span class="kw-tag-badge ${item.inTitle ? 'present' : 'absent'}" title="${item.inTitle ? 'Present in <title>' : 'Missing in <title>'}">Title</span>
              <span class="kw-tag-badge ${item.inDesc ? 'present' : 'absent'}" title="${item.inDesc ? 'Present in Meta Description' : 'Missing in Meta Description'}">Desc</span>
              <span class="kw-tag-badge ${item.inH1 ? 'present' : 'absent'}" title="${item.inH1 ? 'Present in <h1>' : 'Missing in <h1>'}">H1</span>
              <span class="kw-tag-badge ${item.inHeadings ? 'present' : 'absent'}" title="${item.inHeadings ? 'Present in <h2>/<h3>' : 'Missing in <h2>/<h3>'}">H2/3</span>
              <span class="kw-tag-badge ${item.inUrl ? 'present' : 'absent'}" title="${item.inUrl ? 'Present in URL path' : 'Missing in URL path'}">URL</span>
            </div>
          </div>
          <div class="kw-stats">
            <span class="kw-count">${item.count}×</span>
            <span class="kw-density">${item.density}%</span>
          </div>
        </div>
      `;
    });
    listContainer.innerHTML = html;
  }

  toggleBtns.forEach(btn => {
    btn.onclick = () => {
      toggleBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentView = btn.dataset.view;
      renderList();
      if (tableFilter) tableFilter.value = '';
    };
  });

  if (tableFilter) {
    tableFilter.oninput = () => {
      const q = tableFilter.value.toLowerCase().trim();
      const rows = listContainer ? listContainer.querySelectorAll('.kw-row') : [];
      rows.forEach(r => {
        const text = r.getAttribute('data-search') || '';
        r.style.display = text.includes(q) ? '' : 'none';
      });
    };
  }

  function evaluateTarget() {
    if (!targetInput || !targetResult) return;
    const val = targetInput.value.trim();
    if (!val) {
      targetResult.style.display = 'none';
      return;
    }
    const tLower = val.toLowerCase();
    const tSlug = tLower.replace(/\s+/g, '-');

    let count = 0;
    try {
      const esc = val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reg = new RegExp('\\b' + esc + '\\b', 'gi');
      const matches = (data.bodyTextSample || '').match(reg);
      count = matches ? matches.length : 0;
    } catch (e) { }

    const total = kd.totalWords || 1;
    const density = parseFloat(((count / total) * 100).toFixed(2));

    const inTitle = (data.title || '').toLowerCase().includes(tLower);
    const inDesc = (data.description || '').toLowerCase().includes(tLower);
    const inH1 = (data.headings || []).some(h => h.tag === 'H1' && h.text.toLowerCase().includes(tLower));
    const inHeadings = (data.headings || []).some(h => h.text.toLowerCase().includes(tLower));
    const inUrl = (data.url || '').toLowerCase().includes(tLower) || (data.url || '').toLowerCase().includes(tSlug);
    const inFirst100 = (kd.first100Words || '').includes(tLower);

    let densityBadge = '';
    if (density === 0) {
      densityBadge = '<span style="color:#d93025; font-weight:700;">Missing on page (0%)</span>';
    } else if (density >= 0.5 && density <= 2.5) {
      densityBadge = `<span style="color:#00c853; font-weight:700;">Optimal density (${density}%)</span>`;
    } else if (density > 2.5) {
      densityBadge = `<span style="color:#f57c00; font-weight:700;">High density (${density}%) — monitor for stuffing</span>`;
    } else {
      densityBadge = `<span style="color:#4b00ff; font-weight:700;">Low density (${density}%)</span>`;
    }

    targetResult.style.display = 'block';
    targetResult.innerHTML = `
      <div style="background:#f9f7f5; border:1px solid #e1e1e1; border-radius:8px; padding:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
          <strong style="color:#1e064b; font-size:0.85rem;">"${escHtml(val)}"</strong>
          <div>${densityBadge}</div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
          <span class="zone-chip ${inTitle ? 'checked' : 'unchecked'}">${inTitle ? '✓' : '✗'} Title</span>
          <span class="zone-chip ${inDesc ? 'checked' : 'unchecked'}">${inDesc ? '✓' : '✗'} Meta Desc</span>
          <span class="zone-chip ${inH1 ? 'checked' : 'unchecked'}">${inH1 ? '✓' : '✗'} H1</span>
          <span class="zone-chip ${inHeadings ? 'checked' : 'unchecked'}">${inHeadings ? '✓' : '✗'} H2/3</span>
          <span class="zone-chip ${inUrl ? 'checked' : 'unchecked'}">${inUrl ? '✓' : '✗'} URL</span>
          <span class="zone-chip ${inFirst100 ? 'checked' : 'unchecked'}">${inFirst100 ? '✓' : '✗'} 1st 100 words</span>
        </div>
        <div style="font-size:0.75rem; color:#555;">
          Appears <strong>${count}</strong> time${count === 1 ? '' : 's'} across visible page body text.
        </div>
      </div>
    `;
  }

  if (targetCheckBtn) {
    targetCheckBtn.onclick = evaluateTarget;
  }
  if (targetInput) {
    targetInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        evaluateTarget();
      }
    };
  }

  renderList();
}

function exportReport() {
  const data = window._seoData;
  if (!data) return;

  const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 241.4" style="height:36px; width:auto; margin-bottom:12px;"><g><g><path d="M1169.2,109.7v78.7h-28.9v-73.5c0-17.9-7.7-27.9-22.7-27.9s-24.9,10.5-27.7,28.1c-0.8,4.2-1,10.7-1,24.4v48.8H1060v-125 h25.6c0.1,1.1,0.7,12.3,0.7,13c0,0.9,1.1,1.4,1.8,0.8c10.6-8.4,22.3-16.2,38.6-16.2C1153.5,60.9,1169.2,79,1169.2,109.7z"></path><path d="M1013.4,63.4l-0.9,14.3c-0.1,0.9-1.2,1.4-1.8,0.8c-3.5-3.3-16.4-17.5-38.3-17.5c-31.4,0-54.5,27.1-54.5,63.9l0,0 c0,37.3,22.9,64.5,54.5,64.5c21.1,0,34-13.7,36.4-16.7c0.7-0.8,2-0.3,2,0.7c-0.3,3.8-0.8,13.3-4,21.4c-4,10.2-13,19.7-31.1,19.7 c-14.9,0-28.1-5.7-40.6-17.9L920,217.3c13.7,15.5,35.3,24.2,58.8,24.2c37.8,0,60.5-25.9,60.5-68.2V63.4H1013.4z M978.6,163.2 c-18.7,0-31.9-16.2-31.9-38.3S959.9,87,978.6,87c18.7,0,31.9,15.7,31.9,37.9C1010.4,147.1,997.2,163.2,978.6,163.2z"></path><path d="M857.5,151.3c0,23.7-19.9,39.6-49.1,39.6c-22.9,0-43.3-8.9-55.5-21.6l0,0l0,0l9.5-22.6c9.2,8.3,24,20.2,45.1,20.2 c14.7,0,23.2-6.5,23.2-14.7c0-9.5-11.7-12-25.7-14.7c-19.9-4.2-46.3-11-46.3-38.1c0-22.7,18.4-38.3,45.6-38.3 c20.9,0,38.9,8,51.3,18.4l-14.2,19.9c-12-9.5-24.6-14.2-37.1-14.2s-18.7,5.2-18.7,12.7c0,10.5,13.5,13.2,23.4,15.2 C833.9,117.9,857.5,125.4,857.5,151.3z"></path><path d="M434.9,60.9c-35.3,0-60.7,27.4-60.7,65s25.4,65,60.7,65s60.8-27.4,60.8-65S470.3,60.9,434.9,60.9z M434.9,164.7 c-18.7,0-31.9-15.9-31.9-38.9c0-22.9,12.9-38.9,31.9-38.9c18.9,0,31.9,15.9,31.9,38.9S453.6,164.7,434.9,164.7z"></path><path d="M505.9,125.9c0-37.1,25.4-65,59.3-65c26.9,0,46.6,13.5,55.8,38.9l-25.6,9.7c-7-15.7-16.2-22.4-30.1-22.4 c-17.4,0-30.4,16.4-30.4,38.9c0,22.4,12.9,38.9,30.4,38.9c14,0,23.1-6.7,30.1-22.4l25.6,9.7c-9.2,25.4-28.9,38.9-55.8,38.9 C531.3,190.9,505.9,163,505.9,125.9L505.9,125.9L505.9,125.9L505.9,125.9z"></path><path d="M351.4,5.3c-0.5,0-1.1,0.1-1.6,0.4l-18.8,10c-0.4,0.2-0.6,0.6-0.6,1v59.5c0,1-1.2,1.4-1.9,0.8 c-2.8-2.4-9.3-8.5-18.3-12.7c-4.7-2.2-11.6-3.4-17.9-3.4c-31.6,0-54.5,27.4-54.5,65s22.9,65,54.5,65c16.6,0,29.1-8.7,36.7-16.5 c0.5-0.5,0.8-0.8,1.3-1.3c0.7-0.7,1.9-0.3,1.9,0.7l1,14.6h26.1V6.1c0-0.4-0.3-0.8-0.8-0.8C358.5,5.3,351.4,5.3,351.4,5.3z  M298.5,164.7c-18.9,0-31.9-15.9-31.9-38.9S279.9,87,298.5,87c18.7,0,31.9,15.9,31.9,38.9C330.4,148.8,317.5,164.7,298.5,164.7z"></path><path d="M891.5,63.8l-18.1,9.6c-0.4,0.2-0.6,0.6-0.6,1v114h28.9V64.1c0-0.4-0.3-0.8-0.8-0.8h-7.8C892.5,63.4,892,63.5,891.5,63.8 z"></path><path d="M887.2,43.1c9.6,0,17.4-7.8,17.4-17.4s-7.8-17.4-17.4-17.4c-9.6,0-17.4,7.8-17.4,17.4S877.6,43.1,887.2,43.1z"></path><path d="M742.5,63.3v67.9c0,51.5-28.8,59.6-54.5,59.6s-54.5-8.2-54.5-59.6V63.3h28.8v75.1c0,7.3,1.8,26.3,25.7,26.3 s25.7-18.9,25.7-26.3V63.3H742.5z"></path></g><g><path d="M1185.7,175.6v1.8h-4.1v10.9h-2v-10.9h-4.1v-1.8H1185.7z M1200,188.3h-2v-10l-3.9,7.5h-1.1l-3.9-7.4v9.9h-2v-12.7h2.6 l3.8,7.3l3.8-7.3h2.6L1200,188.3L1200,188.3z"></path></g></g><g><path fill="#4C00FF" d="M139.5,139.5V189c0,2.6-2.1,4.7-4.7,4.7H4.7c-2.6,0-4.7-2.1-4.7-4.7V59c0-2.6,2.1-4.7,4.7-4.7h49.4v80.5 c0,2.6,2.1,4.7,4.7,4.7H139.5L139.5,139.5z"></path><path fill="#FF5252" d="M193.7,69.7c0,41.6-24.3,69.7-54.2,69.8V87.1c0-1.5-0.6-3-1.7-4l-27.2-27.2c-1.1-1.1-2.5-1.7-4-1.7H54.2V4.8 c0-2.6,2.1-4.7,4.7-4.7h73.3C167,0,193.7,28,193.7,69.7z"></path><path d="M137.8,83c1.1,1.1,1.7,2.5,1.7,4v52.4H58.9c-2.6,0-4.7-2.1-4.7-4.7V54.2h52.4c1.5,0,3,0.6,4,1.7L137.8,83z"></path></g></svg>';

  const exportDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const exportDateISO = new Date().toISOString().slice(0, 10);
  const pageTitle = data.title || data.url || 'page';
  const fileSlug = pageTitle.replace(/[^a-z0-9]/gi, '-').toLowerCase().replace(/-+/g, '-').slice(0, 50);
  const localeSlug = (data.lang || '').toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'unknown';

  const catColor = (s) => s >= 16 ? '#00c853' : s >= 8 ? '#e65100' : '#d93025';
  const totalColor = (s) => s >= 80 ? '#00c853' : s >= 50 ? '#e65100' : '#d93025';
  const scoreCategories = (scoreData) => scoreData.categories.map(category => `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="color:#1e064b;">${category.name}</strong>
        <strong style="color:${catColor(category.score)}; font-size:1.1rem;">${category.score}/20</strong>
      </div>
      ${category.checks.map(check => `
        <div class="aeo-check-row">
          <span style="color:${check.pass ? '#00c853' : '#d93025'}; font-weight:bold;">${check.pass ? '✓' : '✗'}</span>
          <span style="color:${check.pass ? '#1e064b' : '#888'};">${check.label}</span>
        </div>
      `).join('')}
    </div>
  `).join('');

  const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SEO / AEO Report — ${escHtml(pageTitle)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1e064b; background: #f9f7f5; }
    .header-banner { background: #ffffff; border-bottom: 2px solid #4b00ff; padding: 24px; }
    .header-top { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
    .report-title { font-size: 1.5rem; font-weight: 700; color: #1e064b; margin-bottom: 6px; }
    .meta-line { font-size: 0.85rem; color: #666; margin-bottom: 3px; }
    .meta-line a { color: #4b00ff; word-break: break-all; }
    .container { max-width: 980px; margin: 24px auto; padding: 0 16px; }
    .section { margin-bottom: 28px; }
    .section-title { font-size: 1.1rem; font-weight: 700; color: #1e064b; margin-bottom: 12px; padding-bottom: 6px; border-bottom: 2px solid #e1e1e1; }
    .card { background: #ffffff; border: 1px solid #e1e1e1; border-radius: 8px; padding: 16px; margin-bottom: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
    .label { font-size: 0.75rem; font-weight: 700; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
    .value { font-size: 0.95rem; color: #1e064b; word-break: break-word; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
    .grid-4 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
    .stat-box { text-align: center; padding: 12px; background: #f9f7f5; border-radius: 6px; }
    .stat-num { font-size: 1.5rem; font-weight: 700; color: #4b00ff; }
    .stat-label { font-size: 0.75rem; color: #666; font-weight: 600; }
    .aeo-score-big { font-size: 2.8rem; font-weight: 700; text-align: center; }
    .aeo-check-row { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; padding: 4px 0; }
    .heading-row { display: flex; gap: 8px; align-items: baseline; margin-bottom: 6px; font-size: 0.88rem; }
    .h-badge { background: #e8e4ff; color: #4b00ff; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.7rem; flex-shrink: 0; }
    .indent-H2 { margin-left: 20px; }
    .indent-H3 { margin-left: 40px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    td, th { padding: 8px 10px; border-bottom: 1px solid #f0ecff; text-align: left; }
    th { font-weight: 700; color: #1e064b; background: #f9f7f5; }
  </style>
</head>
<body>
  <div class="header-banner">
    ${logo}
    <div class="report-title">SEO & AEO Analysis Report</div>
    <div class="meta-line"><strong>URL:</strong> <a href="${escHtml(data.url)}">${escHtml(data.url)}</a></div>
    <div class="meta-line"><strong>Page Title:</strong> ${escHtml(data.title || 'N/A')}</div>
    <div class="meta-line"><strong>Detected Locale:</strong> ${escHtml(data.lang || 'N/A')} (${escHtml(getLanguageName(data.lang))}) &bull; <strong>Source:</strong> ${escHtml(data.localeSource || 'N/A')} &bull; <strong>Generated:</strong> ${exportDate}</div>
  </div>

  <div class="container">
    <!-- OVERVIEW -->
    <div class="section">
      <div class="section-title">Overview</div>
      <div class="grid-2">
        <div class="card" style="text-align:center;">
          <div class="label">On-page SEO score</div>
          <div class="aeo-score-big" style="color:${totalColor(data.seo.score)}">${data.seo.score}/100</div>
        </div>
        <div class="card" style="text-align:center;">
          <div class="label">AEO score</div>
          <div class="aeo-score-big" style="color:${totalColor(data.aeo.score)}">${data.aeo.score}/100</div>
        </div>
      </div>
      <p style="font-size:0.82rem; color:#666; margin:0 0 12px;">Checklist scores are directional page audits, not search-ranking predictions.</p>
      <div class="card">
        <div class="label">Meta Title (${data.title ? data.title.length : 0} chars)</div>
        <div class="value">${escHtml(data.title || 'Missing')}</div>
      </div>
      <div class="card">
        <div class="label">Meta Description (${data.description ? data.description.length : 0} chars)</div>
        <div class="value">${escHtml(data.description || 'Missing')}</div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="label">Canonical Link</div>
          <div class="value" style="font-size:0.85rem;">${escHtml(data.canonical)}</div>
        </div>
        <div class="card">
          <div class="label">Robots Tag</div>
          <div class="value">${escHtml(data.robots)}</div>
        </div>
      </div>
      ${data.schemas && data.schemas.length > 0 ? `
      <div class="card">
        <div class="label">Detected Schemas</div>
        <div>${data.schemas.map(s => `<span style="background:#e8e4ff; color:#4b00ff; padding:3px 7px; border-radius:4px; font-size:0.75rem; font-weight:700; margin-right:6px; display:inline-block; margin-top:4px;">${escHtml(s)}</span>`).join('')}</div>
      </div>` : ''}
    </div>

    <!-- KEYWORDS -->
    ${data.keywordsData ? `
    <div class="section">
      <div class="section-title">Keywords Analysis</div>
      <div class="card">
        <div class="grid-3" style="margin-bottom:14px;">
          <div class="stat-box">
            <div class="stat-num">${data.keywordsData.totalWords.toLocaleString()}</div>
            <div class="stat-label">Total Words</div>
          </div>
          <div class="stat-box">
            <div class="stat-num">${data.keywordsData.uniqueWords.toLocaleString()}</div>
            <div class="stat-label">Unique Terms</div>
          </div>
          <div class="stat-box">
            <div class="stat-num">${data.keywordsData.metaCount}</div>
            <div class="stat-label">Meta Keywords</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Top Keyword</th>
              <th>Frequency</th>
              <th>Density</th>
              <th>SEO Zones</th>
            </tr>
          </thead>
          <tbody>
            ${data.keywordsData.topSingles.slice(0, 15).map(k => `
              <tr>
                <td><strong>${escHtml(k.word)}</strong></td>
                <td>${k.count}×</td>
                <td>${k.density}%</td>
                <td>
                  ${k.inTitle ? '<span style="background:#00c853; color:#fff; padding:1px 4px; border-radius:3px; font-size:0.7rem; margin-right:3px;">Title</span>' : ''}
                  ${k.inDesc ? '<span style="background:#00c853; color:#fff; padding:1px 4px; border-radius:3px; font-size:0.7rem; margin-right:3px;">Desc</span>' : ''}
                  ${k.inH1 ? '<span style="background:#00c853; color:#fff; padding:1px 4px; border-radius:3px; font-size:0.7rem; margin-right:3px;">H1</span>' : ''}
                  ${k.inHeadings ? '<span style="background:#00c853; color:#fff; padding:1px 4px; border-radius:3px; font-size:0.7rem; margin-right:3px;">H2/3</span>' : ''}
                  ${k.inUrl ? '<span style="background:#00c853; color:#fff; padding:1px 4px; border-radius:3px; font-size:0.7rem; margin-right:3px;">URL</span>' : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>` : ''}

    <!-- HEADINGS -->
    <div class="section">
      <div class="section-title">Headings Hierarchy</div>
      <div class="card">
        ${data.headings && data.headings.length > 0
          ? data.headings.map(h => `<div class="heading-row indent-${escHtml(h.tag)}"><span class="h-badge">&lt;${escHtml(h.tag)}&gt;</span><span>${escHtml(h.text)}</span></div>`).join('')
          : '<span>No headings found.</span>'
        }
      </div>
    </div>

    <!-- LINKS & IMAGES -->
    <div class="section">
      <div class="section-title">Links & Images</div>
      <div class="grid-2">
        <div class="card">
          <div class="label" style="margin-bottom:8px;">Links Summary</div>
          <div class="grid-2">
            <div class="stat-box"><div class="stat-num">${data.links.total}</div><div class="stat-label">Total</div></div>
            <div class="stat-box"><div class="stat-num">${data.links.unique}</div><div class="stat-label">Unique</div></div>
            <div class="stat-box"><div class="stat-num">${data.links.internal}</div><div class="stat-label">Internal</div></div>
            <div class="stat-box"><div class="stat-num">${data.links.external}</div><div class="stat-label">External</div></div>
          </div>
        </div>
        <div class="card">
          <div class="label" style="margin-bottom:8px;">Images Summary</div>
          <div class="grid-3">
            <div class="stat-box"><div class="stat-num">${data.images.total}</div><div class="stat-label">Total</div></div>
            <div class="stat-box"><div class="stat-num" style="color:${data.images.noAlt === 0 ? '#00c853' : '#d93025'}">${data.images.noAlt}</div><div class="stat-label">No Alt</div></div>
            <div class="stat-box"><div class="stat-num" style="color:${data.images.noTitle === 0 ? '#00c853' : '#d93025'}">${data.images.noTitle}</div><div class="stat-label">No Title</div></div>
          </div>
        </div>
      </div>
    </div>

    <!-- LANGUAGES / HREFLANG -->
    <div class="section">
      <div class="section-title">Languages & Hreflang Alternates (${data.languages ? data.languages.length : 0})</div>
      <div class="card">
        ${data.languages && data.languages.length > 0 ? `
        <table>
          <thead>
            <tr>
              <th>Language</th>
              <th>Name</th>
              <th>URL</th>
            </tr>
          </thead>
          <tbody>
            ${data.languages.map(l => `
              <tr>
                <td><span style="background:#e8e4ff; color:#4b00ff; padding:2px 6px; border-radius:4px; font-weight:700; font-size:0.75rem;">${l.lang.toUpperCase()}</span></td>
                <td>${getLanguageName(l.lang)}</td>
                <td><a href="${escHtml(l.href)}" style="color:#4b00ff; text-decoration:none; font-size:0.8rem;">${escHtml(l.href)}</a></td>
              </tr>
            `).join('')}
          </tbody>
        </table>` : '<span>No hreflang alternate tags found on this page.</span>'}
      </div>
    </div>

    <!-- SEO SCORE BREAKDOWN -->
    ${data.seo ? `
    <div class="section">
      <div class="section-title">On-page SEO Score</div>
      <div class="grid-2">
        ${scoreCategories(data.seo)}
      </div>
    </div>` : ''}

    <!-- AEO BREAKDOWN -->
    ${data.aeo ? `
    <div class="section">
      <div class="section-title">AEO (Answer Engine Optimization)</div>
      <div class="card" style="text-align:center; padding:20px;">
        <div class="label">Overall AEO Score</div>
        <div class="aeo-score-big" style="color:${totalColor(data.aeo.score)}">${data.aeo.score}/100</div>
      </div>
      <div class="grid-2">
        ${scoreCategories(data.aeo)}
      </div>
    </div>` : ''}
  </div>
</body>
</html>`;

  downloadFile(`seo-aeo-report-${fileSlug}-${localeSlug}-${exportDateISO}.html`, content, 'text/html');
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// QA: run window._qaTest() in DevTools console
window._qaTest = function () {
  const results = [];
  const pass = (label) => results.push({ label, ok: true });
  const fail = (label, reason) => results.push({ label, ok: false, reason });

  const tabs = ['overview', 'keywords', 'headings', 'links', 'images', 'social', 'languages', 'accessibility'];
  tabs.forEach(id => {
    document.getElementById(id) ? pass(`Tab content #${id} exists`) : fail(`Tab content #${id} exists`, 'element missing');
  });

  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.length >= 8 ? pass('8+ tab buttons rendered') : fail('8+ tab buttons rendered', `only ${tabBtns.length} found`);

  const aeoContainer = document.getElementById('aeo-categories');
  aeoContainer ? pass('AEO container exists') : fail('AEO container exists', 'element missing');

  const seoContainer = document.getElementById('seo-categories');
  seoContainer ? pass('SEO score container exists') : fail('SEO score container exists', 'element missing');

  const scoreTab = document.querySelector('.tab-btn[data-target="accessibility"]');
  scoreTab && scoreTab.textContent.trim() === 'Scores'
    ? pass('Combined score tab is labeled')
    : fail('Combined score tab is labeled', 'expected Scores tab');

  ['seo-overview-score', 'aeo-overview-score'].every(id => document.getElementById(id))
    ? pass('SEO and AEO overview scores exist')
    : fail('SEO and AEO overview scores exist', 'score element missing');

  const exportBtn = document.getElementById('export-html');
  exportBtn ? pass('Export button exists') : fail('Export button exists', 'missing');

  const langSelector = document.getElementById('lang-selector');
  langSelector ? pass('Language selector exists') : fail('Language selector exists', 'missing');

  const passed = results.filter(r => r.ok).length;
  const failed = results.filter(r => !r.ok);
  console.group(`%c QA Results: ${passed}/${results.length} passed`, `color: ${failed.length ? '#d93025' : '#00c853'}; font-weight:bold;`);
  results.forEach(r => {
    if (r.ok) console.log(`%c ✓ ${r.label}`, 'color:#00c853');
    else console.log(`%c ✗ ${r.label}: ${r.reason}`, 'color:#d93025');
  });
  console.groupEnd();
  return { passed, total: results.length, failed };
};
