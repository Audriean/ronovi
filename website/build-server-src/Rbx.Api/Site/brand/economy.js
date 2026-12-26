(() => {
  const path = location.pathname;
  const profile = /^\/users\/(\d+)\/profile\/?$/.exec(path);
  if (profile) { profileBoostMark(profile[1]); return; }
  const economy = /^\/(upgrades\/robux|robux|plus|premium\/membership)\/?$/.test(path);
  const isPlus = path === '/plus' || path === '/premium/membership';
  const TILE = '[data-testid^="subscription-tile-"],[data-testid^="plus-bundle-card-"]';
  const auth = ['/', '/login', '/newlogin', '/createaccount', '/signup'].includes(path.toLowerCase());
  if (!economy && !auth) return;
  if (auth) {
    if (document.getElementById('rz-add-account') || window.top !== window) return;
    if (!sessionStorage.getItem('ryzon-affiliation-v4')) affiliationGate();
    return;
  }

  function affiliationGate() {
    const gate = document.createElement('div');
    gate.className = 'ryzon-gate';
    gate.innerHTML = '<div class="ryzon-gate-card" role="dialog" aria-modal="true" aria-labelledby="ryzon-gate-title">'
      + '<h2 id="ryzon-gate-title">A quick heads-up</h2>'
      + '<p>Ronovi is a fan-built project and has no affiliation with, endorsement from, or connection to Roblox Corporation.</p>'
      + '<p>Use a password you have not used anywhere else, and do not enter your Roblox password or private details such as your real name, address or school.</p>'
      + '<p>Roblox and related names and logos are trademarks of Roblox Corporation.</p>'
      + '<label class="ryzon-gate-opt"><input type="checkbox" data-gate-private checked><span>I will keep private details to myself and use a unique password</span></label>'
      + '<label class="ryzon-gate-opt"><input type="checkbox" data-gate-unofficial><span>I understand Ronovi is unofficial and unaffiliated with Roblox</span></label>'
      + '<button class="ryzon-gate-accept loading" type="button" aria-disabled="true">'
      + '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 20 20" fill="none">'
      + '<circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="38 12"/>'
      + '</svg><span>Continue</span></button>'
      + '</div>';
    document.body.appendChild(gate);
    const first = gate.querySelector('[data-gate-private]');
    const second = gate.querySelector('[data-gate-unofficial]');
    const accept = gate.querySelector('.ryzon-gate-accept');
    let ready = false;
    const sync = () => {
      const open = first.checked && second.checked;
      if (ready && open) accept.removeAttribute('aria-disabled');
      else accept.setAttribute('aria-disabled', 'true');
    };
    first.addEventListener('change', sync);
    second.addEventListener('change', sync);
    setTimeout(() => { ready = true; accept.classList.remove('loading'); sync(); }, 3000);
    accept.addEventListener('click', () => {
      if (!ready || !(first.checked && second.checked)) return;
      sessionStorage.setItem('ryzon-affiliation-v4', '1');
      gate.remove();
    });
  }
  const ready = setInterval(() => {
    if (!window.React || !window.ReactDOM || !window.ReactStyleGuide?.SimpleModal) return;
    clearInterval(ready);
    const R = window.React, D = window.ReactDOM, Modal = window.ReactStyleGuide.SimpleModal;
    const el = R.createElement;
    function dialog(title, body, seconds = 0, action = 'OK', onAction) {
      const host = document.createElement('div'); document.body.append(host);
      const root = D.createRoot ? D.createRoot(host) : {render: node => D.render(node, host), unmount: () => D.unmountComponentAtNode(host)};
      function Content() {
        const [left, setLeft] = R.useState(seconds);
        R.useEffect(() => { if (!left) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
        const close = () => { if (left > 0) return; root.unmount(); host.remove(); onAction?.(); };
        return el(Modal, {show:true, title, body, actionButtonShow:true, actionButtonText:left ? `Please wait (${left})` : action,
          disableActionButton:left > 0, closeable:false, onAction:close, size:'sm'});
      }
      root.render(el(Content));
    }
    if (auth) return;
    let csrf = document.querySelector('meta[name="csrf-token"]')?.dataset.token || '';
    async function request(url, data) {
      const options = data === undefined ? {} : {method:'POST', headers:{'content-type':'application/json','x-csrf-token':csrf}, body:JSON.stringify(data)};
      let response = await fetch(url, options);
      if (response.status === 403 && response.headers.get('x-csrf-token') && data !== undefined) {
        csrf = response.headers.get('x-csrf-token'); options.headers['x-csrf-token'] = csrf; response = await fetch(url, options);
      }
      const body = await response.json();
      if (!response.ok) throw new Error(body.errors?.[0]?.message || 'Please try again.');
      return body;
    }
    let state;
    async function claimPlus() {
      const result = await request('/v1/economy/plus/claim', {});
      dialog('Plus reward claimed', `${result.amount.toLocaleString()} Ronovi currency has been added to your account.`);
    }
    async function load() {
      state = await request('/v1/economy/status').catch(() => null);
    }
    document.addEventListener('click', event => {
      if (window.RZ_TEST_SITE && event.target.closest(TILE + ',button,a') && /^(Subscribe|Claim Plus|Claim|Active)$/.test((event.target.closest('button,a')?.textContent || '').trim())) {
        event.preventDefault(); event.stopPropagation(); return;
      }
      const hero = isPlus && event.target.closest('button,a');
      if (!hero || hero.closest(TILE) || !/^(Subscribe|Claim Plus)$/.test(hero.textContent.trim())) return;
      event.preventDefault(); event.stopPropagation();
      claimPlus().catch(error => dialog('Plus membership', error.message));
    }, true);
    document.addEventListener('click', event => {
      const tile = event.target.closest(TILE);
      if (!tile || !event.target.closest('button,a')) return;
      event.preventDefault(); event.stopPropagation();
      if (tile.textContent.includes('Boost Plus') && !state?.booster) { dialog('Boost Plus', 'Boost the Ronovi Discord server, then use /refresh to verify your boost.'); return; }
      if (!isPlus) { location.assign('/plus'); return; }
      claimPlus().catch(error => dialog('Plus membership', error.message));
    }, true);
    load();
    const hidePrices = () => document.querySelectorAll(TILE.split(',').map(x => x + ' *').join(',')).forEach(n => {
      if (!n.children.length && !n.closest('button,a') && /^(Free|[$€£]\s?\d[\d.,]*(\s*\/\s*\w+)?)$/i.test(n.textContent.trim())) n.style.display = 'none';
    });
    const tidyPlus = () => {
      if (!isPlus) return;
      document.querySelectorAll('span,p,div').forEach(n => {
        const t = n.textContent.trim();
        if (!n.children.length || n.children.length <= 1) {
          if (/^Starts at\b/.test(t) && n.closest('div')) n.style.display = 'none';
          if (/^By clicking "Subscribe"/.test(t)) n.style.display = 'none';
        }
      });
      document.querySelectorAll('[data-testid^="plus-bundle-card-"] span').forEach(n => {
        const t = n.textContent.trim();
        if (!n.children.length && t === 'Plus 150') n.textContent = 'Ronovi Plus';
        if (!n.children.length && t === 'Plus 2000') n.textContent = 'Boost Plus';
      });
      document.querySelectorAll('h1 > span').forEach(n => {
        const t = n.textContent.trim();
        if (t === 'Our best deal.') n.textContent = 'Free to join.';
        if (t === 'Unlock 20% off.') n.textContent = 'Boost for 10% off.';
      });
      document.querySelectorAll('button,a').forEach(b => {
        const t = b.textContent.trim(), inTile = b.closest(TILE);
        if (inTile && /^\$0(\.00)?\s*\/\s*month$/i.test(t)) { const leaf = [...b.querySelectorAll('*')].find(x => !x.children.length && x.textContent.trim() === t) || b; leaf.textContent = window.RZ_TEST_SITE ? 'Active' : 'Claim'; }
        if (!inTile && t === 'Subscribe') { const leaf = [...b.querySelectorAll('*')].find(x => !x.children.length && x.textContent.trim() === 'Subscribe') || b; leaf.textContent = window.RZ_TEST_SITE ? 'Active' : 'Claim Plus'; }
      });
    };
    hidePrices(); tidyPlus();
    new MutationObserver(() => { hidePrices(); tidyPlus(); }).observe(document.body, { childList: true, subtree: true });
    fetch('/brand/flags.json').then(r => r.json()).catch(() => ({})).then(flags => {
      const mark = () => document.querySelectorAll(TILE).forEach(tile => {
        if (tile.querySelector('.rz-boost, .rz-plus-mark')) return;
        const title = [...tile.querySelectorAll('*')].find(n => !n.children.length && /^(Boost|Ronovi) Plus$/.test(n.textContent.trim()));
        if (!title) return;
        const icon = document.createElement('i'); icon.setAttribute('aria-hidden', 'true');
        if (title.textContent.trim() === 'Boost Plus') {
          if (!flags.boostIcon) return;
          icon.className = 'rz-boost'; icon.style.marginRight = '6px'; icon.style.fontSize = '1.15em';
        } else icon.className = 'icon icon-regular-roblox-plus rz-plus-mark';
        title.insertBefore(icon, title.firstChild);
      });
      mark(); new MutationObserver(mark).observe(document.body, { childList: true, subtree: true });
    });
  }, 100);
  setTimeout(() => clearInterval(ready), 60000);
})();

function profileBoostMark(userId) {
  Promise.all([
    fetch('/brand/flags.json').then(r => r.json()).catch(() => ({})),
    fetch('/v1/users/' + userId + '/boost-plus', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]).then(([flags, who]) => {
    if (!flags.boostIcon || !who.isBoostPlus) return;
    const place = () => {
      if (document.querySelector('.rz-boost-badge')) return;
      const name = document.getElementById('profile-header-title-container-name');
      const row = name && name.nextElementSibling && name.nextElementSibling.classList.contains('inline-flex') ? name.nextElementSibling : null;
      if (!row) return;
      const icon = document.createElement('span');
      icon.setAttribute('aria-label', 'Boost Plus'); icon.title = 'Boost Plus';
      icon.className = 'grow-0 shrink-0 basis-auto icon size-[var(--icon-size-large)] rz-boost-badge';
      icon.style.cssText = 'background:url(/brand/boost-plus.png) center/81.25% no-repeat;-webkit-mask:none;mask:none';
      row.appendChild(icon);
    };
    place(); new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
  });
}

(function () {
  if (!window.RZ_TEST_SITE) return;
  var st = document.createElement('style');
  st.textContent = '.passkey-manage-region,.passkey-upsell,[class*="passkey-upsell"]{display:none!important}';
  document.head.appendChild(st);
  function hide() {
    document.querySelectorAll('.account-info-inline-label').forEach(function (l) {
      if (/^Email:?$/.test(l.textContent.trim())) { var row = l.closest('.settings-text-field-container'); if (row) row.style.display = 'none'; }
    });
    document.querySelectorAll('.passkey-manage-region').forEach(function (r) {
      var section = r.closest('.setting-section');
      if (section && !section.querySelector('.account-info-inline-label, .settings-text-field-container')) section.style.display = 'none';
    });
    document.querySelectorAll('.security-2svsetting-label h4').forEach(function (h) {
      if (/^Email\b/.test(h.textContent.trim())) { var row = h.closest('.section-content') || h.closest('.security-2svsetting-label'); if (row) row.style.display = 'none'; }
    });
    document.querySelectorAll('a[href*="forgot-password"], a[href*="discord.gg"]').forEach(function (a) { a.style.display = 'none'; });
  }
  var t = null; function sched() { if (t) return; t = setTimeout(function () { t = null; try { hide(); } catch (e) { } }, 50); }
  new MutationObserver(sched).observe(document.documentElement, { childList: true, subtree: true }); sched();
})();

(function () {
  function ensure() {
    var uls = document.querySelectorAll('.footer ul.footer-links, footer ul.footer-links');
    for (var u = 0; u < uls.length; u++) {
      var ul = uls[u], priv = null, have = {}, items = ul.children;
      for (var i = 0; i < items.length; i++) {
        var txt = items[i].textContent.trim();
        if (/^Your Privacy Choices/.test(txt)) { priv = items[i]; items[i].style.display = ''; }
        else if (txt === 'Discord' || txt === 'Redeem') { have[txt] = items[i]; items[i].style.display = ''; }
        else if (items[i].style.display !== 'none') items[i].style.display = 'none';
      }
      function add(label, href, ext) {
        if (have[label]) return;
        var li = document.createElement('li'); li.className = 'footer-link';
        var a = document.createElement('a'); a.className = 'text-footer-nav'; a.href = href; a.rel = 'noreferrer'; a.target = ext ? '_blank' : '_self'; a.textContent = label;
        li.appendChild(a); ul.insertBefore(li, priv || null);
      }
      if (window.RZ_TEST_SITE && have.Discord) have.Discord.style.display = 'none';
      if (!window.RZ_TEST_SITE) add('Discord', 'https://discord.gg/M2nr4J5VtQ', true);
      add('Redeem', '/redeem', false);
    }
  }
  var t = null; function sched() { if (t) return; t = setTimeout(function () { t = null; try { ensure(); } catch (e) { } }, 50); }
  new MutationObserver(sched).observe(document.documentElement, { childList: true, subtree: true }); sched();
})();

(function () {
  if (window.RZ_TEST_SITE || !/^\/my\/account/i.test(location.pathname)) return;
  function rename() {
    document.querySelectorAll('.account-info-inline-label').forEach(function (l) { var v = l.textContent.trim(); if (/^Email:?$/.test(v)) l.textContent = l.textContent.replace('Email', 'Discord'); else if (/^Passkey:?$/.test(v)) l.textContent = l.textContent.replace('Passkey', 'Discord Login'); });
  }
  var t = null; function sched() { if (t) return; t = setTimeout(function () { t = null; try { rename(); } catch (e) { } }, 100); }
  new MutationObserver(sched).observe(document.documentElement, { childList: true, subtree: true }); sched();
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button, a') : null;
    if (!b) return;
    for (var row = b.parentElement; row && row !== document.body; row = row.parentElement) {
      var labels = row.querySelectorAll('.account-info-inline-label');
      if (labels.length > 1) return;
      if (labels.length === 1) {
        if (!/^Discord:?$/.test(labels[0].textContent.trim())) return;
        e.preventDefault(); e.stopImmediatePropagation();
        location.href = '/auth/discord?return=' + encodeURIComponent('/my/account');
        return;
      }
    }
  }, true);
})();

(function () {
  if (window.RZ_TEST_SITE) return;
  function isEmailForm(modal) { return !!(modal && modal.querySelector('input.verification-upsell-modal-input[type=email]')); }
  if (!document.getElementById('rz-discord-upsell-css')) {
    var st = document.createElement('style'); st.id = 'rz-discord-upsell-css';
    st.textContent = 'input.verification-upsell-modal-input[type=email]{display:none!important}';
    document.head.appendChild(st);
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.verification-upsell-btn') : null;
    if (!b || !isEmailForm(b.closest('.modal-content'))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    location.href = '/auth/discord?return=' + encodeURIComponent(location.pathname + location.search);
  }, true);
})();

(function () {
  if (!/^\/my\/(avatar|character\.aspx)\/?$/i.test(location.pathname)) return;
  if (!document.getElementById('ryz-builder-icons')) {
    const st = document.createElement('style'); st.id = 'ryz-builder-icons';
    st.textContent = "@font-face{font-family:'BuilderIcons';src:url('/avatar-studio/BuilderIcons-Regular.woff2') format('woff2');font-display:block}"
      + '.ryz-avatar-tools{position:absolute;display:flex;gap:8px;z-index:2}'
      + ".ryz-avatar-tools button{min-width:0;width:40px;padding:0;display:inline-flex;align-items:center;justify-content:center}"
      + ".ryz-avatar-tools i{font-family:'BuilderIcons';font-style:normal;font-size:22px;line-height:1;font-feature-settings:'liga';-webkit-font-smoothing:antialiased}";
    document.head.appendChild(st);
  }
  const TOOLS = [['three-sliders-horizontal', '/my/avatar/adjust', 'Accessory Adjustment'], ['person-photo-camera', '/my/avatar/profile-picture', 'Edit Profile Picture']];
  function place() {
    const toggle = document.querySelector('#UserAvatar .toggle-three-dee');
    const holder = toggle && toggle.parentElement;
    if (!holder) return;
    if (holder.querySelector('.ryz-avatar-tools')) return align();
    const box = document.createElement('div'); box.className = 'ryz-avatar-tools';
    for (const [icon, href, label] of TOOLS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = toggle.className.replace('toggle-three-dee', '').trim();
      b.title = label; b.setAttribute('aria-label', label);
      const i = document.createElement('i'); i.textContent = icon; b.appendChild(i);
      b.addEventListener('click', () => {
        const dark=document.body.classList.contains('dark-theme')||document.documentElement.classList.contains('dark-theme');
        const light=document.body.classList.contains('light-theme')||document.documentElement.classList.contains('light-theme');
        const theme=dark?'dark':light?'light':document.documentElement.dataset.theme;
        if(theme==='dark'||theme==='light'){try{sessionStorage.setItem('ryzon-avatar-theme',theme);}catch(e){}location.href=href+'?theme='+theme;}
        else location.href=href;
      });
      box.appendChild(b);
    }
    if (getComputedStyle(holder).position === 'static') holder.style.position = 'relative';
    holder.appendChild(box);
    align();
  }
  function align() {
    const toggle = document.querySelector('#UserAvatar .toggle-three-dee'), box = document.querySelector('.ryz-avatar-tools'), frame = document.getElementById('UserAvatar');
    if (!toggle || !box || !frame) return;
    const h = box.parentElement.getBoundingClientRect(), t = toggle.getBoundingClientRect(), f = frame.getBoundingClientRect();
    box.style.top = (t.top - h.top) + 'px'; box.style.bottom = 'auto';
    box.style.left = Math.max(0, f.left - h.left + (f.right - t.right)) + 'px';
  }
  addEventListener('resize', align);
  new MutationObserver(place).observe(document.documentElement, { childList: true, subtree: true });
  place();
})();

(function(){
 function remember(){
  const h=document.documentElement,b=document.body;
  const dark=h.classList.contains('dark-theme')||b?.classList.contains('dark-theme');
  const light=h.classList.contains('light-theme')||b?.classList.contains('light-theme');
  const theme=dark?'dark':light?'light':h.dataset.theme;
  if(theme==='dark'||theme==='light')try{sessionStorage.setItem('ryzon-avatar-theme',theme);}catch(e){}
 }
 const observer=new MutationObserver(remember);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme']});
 if(document.body)observer.observe(document.body,{attributes:true,attributeFilter:['class']});
 remember();document.addEventListener('DOMContentLoaded',()=>{if(document.body)observer.observe(document.body,{attributes:true,attributeFilter:['class']});remember();});
})();

(function () {
  if (!/^\/my\/(avatar|character\.aspx)\/?$/i.test(location.pathname)) return;
  const url = id => id ? '/uploaded-assets/' + (8000000000000000n + BigInt(id)).toString() : null;
  let current = null;
  function paint() {
    const back = document.querySelector('#UserAvatar .avatar-back') || document.querySelector('.avatar-back');
    if (!back) return;
    const want = current ? 'url("' + current + '")' : '';
    if (back.dataset.ryzBackground === (current || '')) return;
    back.dataset.ryzBackground = current || '';
    if (want) {
      back.style.setProperty('background-image', want, 'important');
      back.style.setProperty('background-size', 'cover', 'important');
      back.style.setProperty('background-position', 'center', 'important');
      const pic = new Image(), mine = current;
      pic.onload = () => { if (current === mine && pic.naturalWidth > pic.naturalHeight) back.style.setProperty('background-size', '100% 100%', 'important'); };
      pic.src = current;
      back.style.setProperty('background-repeat', 'no-repeat', 'important');
    } else ['background-image', 'background-size', 'background-position', 'background-repeat'].forEach(p => back.style.removeProperty(p));
  }
  function set(id) { const next = url(id); if (next === current) return; current = next; const b = document.querySelector('.avatar-back'); if (b) delete b.dataset.ryzBackground; paint(); }
  function fromAvatar(o) {
    if (!o || typeof o !== 'object') return;
    if ('equippedBackgroundAssetId' in o) return set(o.equippedBackgroundAssetId);
    const c = o.avatarConfigurations; if (c && typeof c === 'object') set(c.background && c.background.backgroundAsset && c.background.backgroundAsset.id);
  }
  function fromRequest(body) {
    if (typeof body !== 'string' || body.indexOf('backgroundRequestModel') < 0) return;
    try { const o = JSON.parse(body); const m = (o.updateAvatarConfig || o.updateOutfitConfig || {}).backgroundRequestModel; if (m) set(m.id); } catch (e) { }
  }
  const isAvatar = u => /\/avatar\/v\d\/avatar(\?|$)/.test(u || '');
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this._ryzUrl = String(u); this._ryzMethod = String(m).toUpperCase(); return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (isAvatar(this._ryzUrl)) {
      if (this._ryzMethod !== 'GET') fromRequest(body);
      else this.addEventListener('load', function () { if (this.status === 200) try { fromAvatar(JSON.parse(this.responseText)); } catch (e) { } });
    }
    return send.apply(this, arguments);
  };
  const f = window.fetch;
  if (f) window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : input && input.url, m = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (isAvatar(u) && m !== 'GET') fromRequest(init && init.body);
    const r = f.apply(this, arguments);
    if (isAvatar(u) && m === 'GET') r.then(x => x.ok && x.clone().json().then(fromAvatar)).catch(() => { });
    return r;
  };
  (f || fetch)('/_h/avatar/v4/avatar', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(fromAvatar).catch(() => { });
  new MutationObserver(paint).observe(document.documentElement, { childList: true, subtree: true });
})();

(function () {
  const m = location.pathname.match(/^\/users\/(\d+)\/profile\/?$/i);
  if (!m) return;
  const With = 'profile-avatar-background-with-image', Empty = 'profile-avatar-background-empty-state';
  let image = null;
  const sizes = {};
  function fit(e) {
    const url = (getComputedStyle(e).backgroundImage.match(/url\("?(.*?)"?\)/) || [])[1];
    if (!url) return;
    const n = sizes[url];
    if (!n) { if (n === undefined) { sizes[url] = 0; const i = new Image(); i.onload = () => { sizes[url] = i.naturalWidth / i.naturalHeight; fitAll(); }; i.src = url; } return; }
    const stretch = n > 1;
    if (stretch !== (e.dataset.ryzStretch === '1')) {
      e.dataset.ryzStretch = stretch ? '1' : '';
      if (stretch) { e.style.setProperty('background-size', '100% 100%', 'important'); e.style.setProperty('background-position', 'center', 'important'); }
      else { e.style.removeProperty('background-size'); e.style.removeProperty('background-position'); }
    }
  }
  const fitAll = () => document.querySelectorAll('.' + With).forEach(fit);
  addEventListener('resize', fitAll);
  function keep() {
    if (image) for (const e of document.querySelectorAll('.' + Empty)) {
      e.classList.remove(Empty); e.classList.add(With); e.dataset.ryzBackground = '1';
      e.style.setProperty('background-image', 'url("' + image + '")', 'important');
    }
    fitAll();
  }
  const csrf = () => (document.querySelector('meta[name="csrf-token"]') || {}).dataset?.token || '';
  function load(token) {
    return fetch('/_h/apis/profile-platform-api/v1/profiles/get', {
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-csrf-token': token || csrf() },
      body: JSON.stringify({ profileId: m[1], profileType: 'User', components: [{ component: 'ProfileBackground' }] }),
    }).then(r => r.status === 403 && r.headers.get('x-csrf-token') && !token ? load(r.headers.get('x-csrf-token')) : r.ok ? r.json() : null);
  }
  load().then(o => {
    const id = o && o.components && o.components.ProfileBackground && o.components.ProfileBackground.assetId;
    if (!id) return;
    image = '/uploaded-assets/' + (8000000000000000n + BigInt(id)).toString();
    keep();
  }).catch(() => { });
  new MutationObserver(keep).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
})();
