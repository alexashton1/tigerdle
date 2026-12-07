/* Shared site chrome: header nav + footer + subscribe widget + toast helper.
   Include after supabase-client.js. Call renderChrome('home'|'play'|'blog') at top of <body>. */

/* Makes the site installable to a phone's home screen. Runs once,
   on every page, via chrome.js. No need to edit each page's <head>
   individually. Uses the same origin as everything else, so a
   signed-in session carries over into the installed app exactly like
   opening the site in a normal tab. There's no separate storage for
   an "installed" version, it's the same website either way. */
(function setupPWA(){
  if(!document.querySelector('link[rel="manifest"]')){
    const manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    manifestLink.href = 'manifest.json';
    document.head.appendChild(manifestLink);
  }
  if(!document.querySelector('meta[name="theme-color"]')){
    const themeColor = document.createElement('meta');
    themeColor.name = 'theme-color';
    themeColor.content = '#f7a41d';
    document.head.appendChild(themeColor);
  }
  // iOS Safari ignores the manifest for "Add to Home Screen" and needs
  // these specific tags instead.
  if(!document.querySelector('meta[name="apple-mobile-web-app-capable"]')){
    const cap = document.createElement('meta');
    cap.name = 'apple-mobile-web-app-capable';
    cap.content = 'yes';
    document.head.appendChild(cap);
  }
  if(!document.querySelector('meta[name="apple-mobile-web-app-title"]')){
    const title = document.createElement('meta');
    title.name = 'apple-mobile-web-app-title';
    title.content = 'TIGERDLE';
    document.head.appendChild(title);
  }
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').catch(()=>{ /* not critical if this fails */ });
  }
})();

/* Date + countdown to the next puzzles (UK midnight), shown in the strip
   above the nav on every page. Pure display, nothing depends on it. */
function startTicker(){
  const dateEl = document.getElementById('tk-date'), cdEl = document.getElementById('tk-count');
  if(!dateEl || !cdEl) return;
  const dFmt = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/London', weekday:'short', day:'numeric', month:'short' });
  const tFmt = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/London', hour:'numeric', minute:'numeric', second:'numeric', hourCycle:'h23' });
  const pad = n => String(n).padStart(2,'0');
  function tick(){
    const now = new Date();
    const p = tFmt.formatToParts(now), g = t => Number(p.find(x => x.type === t).value);
    const left = 86400 - (g('hour')*3600 + g('minute')*60 + g('second'));
    dateEl.textContent = dFmt.format(now);
    const txt = pad(Math.floor(left/3600)) + ':' + pad(Math.floor((left%3600)/60)) + ':' + pad(left%60);
    cdEl.textContent = txt;
    document.querySelectorAll('[data-countdown]').forEach(el => { el.textContent = txt; });
  }
  tick();
  clearInterval(startTicker._t);
  startTicker._t = setInterval(tick, 1000);
}

function renderChrome(current){
  const mainEl = document.querySelector('main, [role="main"]');
  if(mainEl && !mainEl.id) mainEl.id = 'main';
  const header = document.getElementById('site-header');
  if(header){
    header.innerHTML = `
      <a class="skip-link" href="#main">Skip to content</a>
      <div class="tk"><div class="tk-in"><span id="tk-date">&nbsp;</span><span>Next puzzles in <b id="tk-count">--:--:--</b></span></div></div>
      <div class="wrap">
        <div class="brandrow">
          <a class="brand" href="index.html" aria-label="Tigerdle home">
            <span class="mark" aria-hidden="true"></span>
            <span class="logo">Tiger<em>dle</em></span>
          </a>
          <div class="nav-group">
            <nav class="site-nav">
              <a href="index.html" ${current==='home'?'class="current"':''}>Home</a>
              <a href="game.html" ${current==='play'?'class="current"':''}>Play</a>
              <a href="blog.html" ${current==='blog'?'class="current"':''}>Blog</a>
              <a href="predictor.html" class="auth-nav-link${current==='predictor'?' current':''}" id="nav-predictor-link">Predictor</a>
              <a href="leagues.html" class="auth-nav-link${current==='leagues'?' current':''}" id="nav-leagues-link">Leagues</a>
            </nav>
            <a href="account.html" class="account-btn ${current==='account'?'current':''}" id="header-account-btn">Sign In</a>
          </div>
        </div>
      </div>`;
    startTicker();
    updateAccountButtonAuthState();
  }
  const footer = document.getElementById('site-footer');
  if(footer){
    const socialLinks = [];
    if(typeof X_URL !== 'undefined' && X_URL && !X_URL.includes('YOUR-USERNAME')){
      socialLinks.push(`<a class="social-icon" href="${X_URL}" target="_blank" rel="noopener" aria-label="Follow on X" title="Follow on X">𝕏</a>`);
    }
    if(typeof REDDIT_URL !== 'undefined' && REDDIT_URL && !REDDIT_URL.includes('YOUR-USERNAME')){
      socialLinks.push(`<a class="social-icon" href="${REDDIT_URL}" target="_blank" rel="noopener" aria-label="Join us on Reddit" title="Join us on Reddit">r/</a>`);
    }
    footer.innerHTML = `
      <div class="stripe-bar"></div>
      <div class="wrap">
        <div class="subscribe-box" id="subscribe-box">
          <h3>Get new puzzles &amp; posts by email</h3>
          <p>One email when there's something new: a blog post, a fresh goal-guess puzzle, nothing else.</p>
          <div class="subscribe-row">
            <input type="email" id="sub-email" placeholder="you@email.com" autocomplete="email" aria-label="Email address">
            <button id="sub-btn">Subscribe</button>
          </div>
          <div class="subscribe-msg" id="sub-msg"></div>
        </div>
        ${socialLinks.length ? `<div class="social-row">${socialLinks.join('')}</div>` : ''}
        <footer class="sitefoot">
          <div class="foot-grid">
            <div class="foot-brand">
              <div class="logo">Tiger<em>dle</em></div>
              <p>A fan-made puzzle site, built for the amber &amp; black. Not affiliated with Hull City AFC.</p>
            </div>
            <div class="foot-links">
              <a href="about.html" class="footer-link">About &amp; FAQ</a>
              <a href="privacy.html" class="footer-link">Privacy</a>
              <a href="terms.html" class="footer-link">Terms</a>
              ${typeof TIP_JAR_URL !== 'undefined' && TIP_JAR_URL && !TIP_JAR_URL.includes('YOUR-USERNAME')
                ? `<a class="tipjar-link" href="${TIP_JAR_URL}" target="_blank" rel="noopener">Buy me a coffee</a>`
                : ''}
            </div>
          </div>
        </footer>
      </div>`;
    document.getElementById('sub-btn').addEventListener('click', subscribeSubmit);
    document.getElementById('sub-email').addEventListener('keydown', e=>{ if(e.key==='Enter') subscribeSubmit(); });
  }
  if(!document.getElementById('toast')){
    const t = document.createElement('div');
    t.className='toast'; t.id='toast';
    document.body.appendChild(t);
  }
}

/* If someone's already signed in, from a magic-link click on ANY page,
   not just this one, this shows it in the header immediately. Supabase
   persists sessions in localStorage by default, shared across every
   page on the same domain, so this isn't re-checking a login each time,
   just surfacing a session that's already there. */
async function updateAccountButtonAuthState(){
  const btn = document.getElementById('header-account-btn');
  if(!btn || typeof sb === 'undefined' || !sb.auth) return;

  function revealAuthNavLinks(animate){
    document.querySelectorAll('.auth-nav-link').forEach(link=>{
      if(link.classList.contains('visible')) return; // already shown, never re-animate
      link.classList.add('visible');
      if(animate) link.classList.add('animate-in');
    });
  }
  function markSignedIn(user){
    const label = user.email ? user.email.split('@')[0] : 'Account';
    btn.textContent = label;
    btn.title = `Signed in as ${user.email}`;
    btn.classList.add('signed-in');
  }

  // A single source of truth for this, rather than a separate getSession()
  // call racing against this listener. onAuthStateChange reliably fires
  // once on setup with whatever the current session is (event
  // 'INITIAL_SESSION' if signed in, or none if not), then again for any
  // real sign-in that happens afterward. Mixing two separate async paths
  // here was the likely cause of the nav links being fine on the page
  // someone signed in on, but not reliably showing after navigating on to
  // a page with more of its own async work competing at load time.
  function markSignedOut(){
    btn.textContent = 'Sign In';
    btn.title = '';
    btn.classList.remove('signed-in');
    document.querySelectorAll('.auth-nav-link').forEach(link=>{
      link.classList.remove('visible', 'animate-in');
    });
  }

  sb.auth.onAuthStateChange((event, session)=>{
    if(!session?.user){
      if(event === 'SIGNED_OUT') markSignedOut();
      return;
    }
    markSignedIn(session.user);
    // Only the live SIGNED_IN event is someone watching it happen,
    // arriving on a page already signed in shouldn't animate anything.
    revealAuthNavLinks(event === 'SIGNED_IN');
    checkForNewAchievements(session.user.id);
  });
}

// Builds its own toast element rather than relying on one already being
// on the page. Not every page has one, and achievements can genuinely
// be earned from any of them (a game, a prediction, joining a league),
// so this needs to work everywhere without assuming anything about
// what markup that particular page happens to already have.
function showAchievementToast(icon, name, tier){
  const el = getOrCreateAchievementToastEl();
  const tierLabel = tier.charAt(0).toUpperCase() + tier.slice(1);
  el.querySelector('#achievement-toast-content').innerHTML = `<span style="font-size:28px;">${icon}</span><span style="font-family:'Barlow',sans-serif;"><span style="font-family:var(--mono); font-size:9.5px; color:var(--amber-soft); text-transform:uppercase; letter-spacing:.05em; display:block;">Achievement unlocked: ${tierLabel}</span><span style="color:var(--paper); font-size:14px; font-weight:600;">${name}</span></span>`;
  animateAchievementToast(el);
}
function showAchievementSummaryToast(count){
  const el = getOrCreateAchievementToastEl();
  el.querySelector('#achievement-toast-content').innerHTML = `<span style="font-size:28px;">🎉</span><span style="font-family:'Barlow',sans-serif;"><span style="font-family:var(--mono); font-size:9.5px; color:var(--amber-soft); text-transform:uppercase; letter-spacing:.05em; display:block;">${count} achievements unlocked</span><span style="color:var(--paper); font-size:14px; font-weight:600;">See them all on your Achievements page</span></span>`;
  animateAchievementToast(el);
}
function getOrCreateAchievementToastEl(){
  let el = document.getElementById('achievement-toast');
  if(!el){
    el = document.createElement('div');
    el.id = 'achievement-toast';
    el.style.cssText = 'position:fixed; bottom:24px; left:50%; transform:translateX(-50%) translateY(120%); z-index:200; background:var(--ink-2); border:1px solid var(--amber); border-radius:12px; padding:12px 34px 12px 20px; display:flex; align-items:center; gap:12px; box-shadow:0 8px 28px rgba(0,0,0,0.5); transition:transform .35s ease; max-width:90vw; cursor:pointer;';
    el.innerHTML = `
      <div id="achievement-toast-content" style="display:flex; align-items:center; gap:12px;"></div>
      <span id="achievement-toast-close" style="position:absolute; top:6px; right:9px; font-family:var(--mono); font-size:16px; color:var(--paper-dim); line-height:1; cursor:pointer; padding:2px;">&times;</span>
    `;
    // Clicking anywhere on the toast dismisses it early, not just the
    // close button specifically. The whole thing is an obvious target.
    el.addEventListener('click', dismissAchievementToast);
    document.body.appendChild(el);
  }
  return el;
}
function dismissAchievementToast(){
  const el = document.getElementById('achievement-toast');
  if(!el) return;
  el.style.transform = 'translateX(-50%) translateY(120%)';
  clearTimeout(animateAchievementToast._t);
}
function animateAchievementToast(el){
  requestAnimationFrame(()=>{ el.style.transform = 'translateX(-50%) translateY(0)'; });
  clearTimeout(animateAchievementToast._t);
  animateAchievementToast._t = setTimeout(()=>{ el.style.transform = 'translateX(-50%) translateY(120%)'; }, 4200);
}

// Runs on every page while signed in. Achievements can be earned from
// any of them, so notification can't be tied to just one place (like
// only the Achievements page itself, which someone might rarely visit).
async function checkForNewAchievements(userId){
  try{
    await sb.rpc('calculate_achievements', { uid: userId });
    const { data: unseen } = await sb.from('user_achievements').select('achievement_key').eq('user_id', userId).eq('seen', false);
    if(!unseen || !unseen.length) return;

    const keys = unseen.map(u => u.achievement_key);
    // Marked seen immediately, before any toast is shown, not after.
    // Showing them first and marking seen last left a window where
    // navigating to a new page quickly could re-fetch the same
    // still-unseen rows and show them a second time. This closes that
    // gap down to a single database round trip instead of the whole
    // staggered toast sequence.
    await sb.from('user_achievements').update({ seen: true }).eq('user_id', userId).in('achievement_key', keys);

    const { data: defs } = await sb.from('achievement_definitions').select('*').in('key', keys);
    const sorted = (defs||[]).sort((a,b)=>a.sort_order-b.sort_order);
    // More than a few at once, most likely a first login after a
    // backfill catches someone up on a lot of history at once, reads
    // better as one summary than a long, slow drip of individual
    // toasts stacking up over the better part of a minute.
    if(sorted.length > 3){
      showAchievementSummaryToast(sorted.length);
    } else {
      sorted.forEach((d, i)=>{
        setTimeout(()=> showAchievementToast(d.icon, d.name, d.tier), i * 4500);
      });
    }
  }catch(e){ /* not critical, worst case, it shows next page load instead */ }
}

async function subscribeSubmit(){
  const input = document.getElementById('sub-email');
  const msg = document.getElementById('sub-msg');
  const email = (input.value||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ msg.textContent = 'Enter a valid email address.'; return; }
  msg.textContent = 'Subscribing…';
  try{
    const { error } = await sb.from('subscribers').insert({ email });
    if(error){
      if(String(error.message||'').toLowerCase().includes('duplicate')){
        msg.textContent = "You're already subscribed \u2014 nice.";
      } else {
        msg.textContent = 'Could not subscribe right now, try again shortly.';
      }
    } else {
      msg.textContent = "You're in. Look out for the next post.";
      input.value = '';
    }
  } catch(e){
    msg.textContent = 'Could not reach the server \u2014 try again shortly.';
  }
}

function toast(message){
  const t = document.getElementById('toast');
  if(!t) return;
  t.textContent = message;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(()=>t.classList.remove('show'), 1800);
}


/* ---------- In-game navigation: the teamsheet, in miniature ----------
   One list drives the numbered strip shown at the top of every game (same
   shirt numbers as the homepage teamsheet), so adding a game means adding a
   line here and a row on the homepage. Guess the Tiger and Mystery Tiger sit
   on "the bench". A page opts in with <div id="game-nav"></div> and
   renderGameNav('<key>'). Styles live in assets/style.css (.gn-*). */
const GAME_NAV = [
  { key:'rc',          num:'1',  name:'Roll Call',          href:'rollcall.html',     group:'main', tick:true },
  { key:'m1',          num:'2',  name:'Tigerdle',           href:'game.html?mode=m1', group:'main', tick:true },
  { key:'squadspin',   num:'3',  name:'Squad Spin',         href:'squadspin.html',    group:'main' },
  { key:'higherlower', num:'4',  name:'Higher or Lower',    href:'higherlower.html',  group:'main' },
  { key:'m4',          num:'5',  name:'Guess the Opponent', href:'game.html?mode=m4', group:'main', tick:true },
  { key:'m2',          num:'12', name:'Guess the Tiger',    href:'game.html?mode=m2', group:'more', tick:true },
  { key:'m3',          num:'14', name:'Mystery Tiger',      href:'game.html?mode=m3', group:'more', tick:true },
];

function renderGameNav(currentKey){
  const host = document.getElementById('game-nav');
  if(!host) return;

  const doneToday = key => {
    try{
      const raw = localStorage.getItem(`tigerdle_${key}_${dateKey()}`);
      return !!raw && !!JSON.parse(raw).done;
    }catch(e){ return false; }
  };
  const main = GAME_NAV.filter(g => g.group === 'main');
  const more = GAME_NAV.filter(g => g.group === 'more');
  const tile = g => `<a class="gn-tile${g.key === currentKey ? ' current' : ''}" href="${g.href}" data-key="${g.key}"${g.key === currentKey ? ' aria-current="page"' : ''} aria-label="${g.name}">
      <span class="gn-num" aria-hidden="true">${g.num}</span><span class="gn-name">${g.name}</span>${g.tick && doneToday(g.key) ? '<span class="gn-tick" title="Done today">✓</span>' : ''}</a>`;

  const left = more.filter(g => !doneToday(g.key)).length;
  const inMore = more.some(g => g.key === currentKey);
  host.innerHTML = `<nav class="gn" aria-label="Games">
    <div class="gn-grid">${main.map(tile).join('')}
      <button class="gn-tile gn-more${inMore ? ' open' : ''}" type="button" aria-expanded="${inMore}" aria-controls="gn-panel" aria-label="The bench: ${more.length} more games">
        <span class="gn-num" aria-hidden="true">+${more.length}</span>
        <span class="gn-name">The bench</span>${left ? `<span class="gn-tick" title="${left} left today">${left}</span>` : '<span class="gn-tick" title="All done today">✓</span>'}
      </button>
    </div>
    <div class="gn-panel" id="gn-panel"${inMore ? '' : ' hidden'}>${more.map(tile).join('')}</div>
  </nav>`;

  const panel = host.querySelector('#gn-panel'), moreBtn = host.querySelector('.gn-more');
  moreBtn.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    moreBtn.classList.toggle('open', open);
    moreBtn.setAttribute('aria-expanded', String(open));
  });

  // On the four-puzzle page the tiles switch puzzle in place (no reload) by
  // driving that page's own tab buttons, which stay in the page, hidden.
  host.addEventListener('click', e => {
    const a = e.target.closest('a.gn-tile');
    if(!a) return;
    const tab = /^m[1-4]$/.test(a.dataset.key) ? document.querySelector(`.tab-btn[data-mode="${a.dataset.key}"]`) : null;
    if(!tab) return;
    e.preventDefault();
    tab.click();
    host.querySelectorAll('.gn-tile[data-key]').forEach(t => {
      const cur = t.dataset.key === a.dataset.key;
      t.classList.toggle('current', cur);
      cur ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current');
    });
    if(more.some(g => g.key === a.dataset.key) && panel.hidden){ moreBtn.click(); }
    try{ history.replaceState(null, '', 'game.html?mode=' + a.dataset.key); }catch(_){}
  });
}
