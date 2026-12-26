browser.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    void browser.tabs.create({
      url: browser.runtime.getURL('library/library.html'),
    });
  }
});
