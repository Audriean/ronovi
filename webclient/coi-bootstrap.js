(() => {
  const scriptUrl = document.currentScript.src;
  const reloadKey = 'ronovi-coi-reload-pending';
  const status = document.getElementById('status');

  const showError = (message) => {
    console.error(`[cross-origin isolation] ${message}`);
    if (status) status.textContent = message;
  };

  const loadWasmLoader = () => {
    const script = document.createElement('script');
    script.src = new URL('./WasmLoader.js', scriptUrl).href;
    document.head.appendChild(script);
  };

  if (self.crossOriginIsolated) {
    sessionStorage.removeItem(reloadKey);
    loadWasmLoader();
    return;
  }

  if (sessionStorage.getItem(reloadKey)) {
    sessionStorage.removeItem(reloadKey);
    showError('Cross-origin isolation is unavailable. Use a browser that supports SharedArrayBuffer and enable service workers for this site.');
    return;
  }

  if (!('serviceWorker' in navigator)) {
    showError('Cross-origin isolation requires service-worker support to run this client on GitHub Pages.');
    return;
  }

  const workerUrl = new URL('./coi-serviceworker.js', scriptUrl);
  const scope = new URL('./', scriptUrl);
  navigator.serviceWorker.register(workerUrl.href, { scope: scope.pathname })
    .then(() => {
      const reloadWhenControlled = () => {
        sessionStorage.setItem(reloadKey, '1');
        location.reload();
      };

      if (navigator.serviceWorker.controller) {
        reloadWhenControlled();
        return;
      }

      navigator.serviceWorker.addEventListener('controllerchange', reloadWhenControlled, { once: true });
    })
    .catch((error) => {
      showError(`Could not enable cross-origin isolation: ${error.message}`);
    });
})();
