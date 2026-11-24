// Background Service Worker for SEO / AEO Analyzer (Manifest V3)

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('SEO / AEO Analyzer installed.');
  } else if (details.reason === 'update') {
    console.log(`SEO / AEO Analyzer updated to version ${chrome.runtime.getManifest().version}.`);
  }
});
