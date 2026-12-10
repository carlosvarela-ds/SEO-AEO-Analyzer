// Light / dark theme for the popup. Light is the default.
// Loaded from <head> (external file: MV3 extension pages block inline scripts),
// so the saved theme is applied before the body paints.
(function () {
  var KEY = 'seoAeoTheme';
  var theme = 'light';

  try {
    theme = localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch (e) {
    theme = 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);

  function save(value) {
    try { localStorage.setItem(KEY, value); } catch (e) { /* storage unavailable: keep in-memory only */ }
  }

  function render() {
    document.documentElement.setAttribute('data-theme', theme);
    var btn = document.getElementById('theme-toggle');
    if (!btn) return;
    var label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
  }

  document.addEventListener('DOMContentLoaded', function () {
    render();
    var btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      theme = theme === 'dark' ? 'light' : 'dark';
      save(theme);
      render();
    });
  });
})();
