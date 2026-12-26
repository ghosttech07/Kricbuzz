// Account, sign-in, settings, tickets and fixtures. Loaded when one of them is opened, or a moment after the start.
import { S, applyPrefs, syncPush, h, plural, placeOf, etaEl, $, waiting, openAuth, off, footNote, subHead, liveNo, api, emptyCard, icon, signOut, followsMatch, upcomingCard, toast, tr, setTitle, face, paintNav, slimUser, paintAuth, photoRow, pickPhoto, skel, errBox, loadPreds, loadPhoto, route, alertsOn, setAlerts, testAlert, WORDS, LANG } from '/app.js';
import { money, twoLogos, pageHead, listCard, chev, kvRows, tilesCard, num, segBar } from '/pages/shared.js';
import { fixtureOf } from '/shared/game.js';
function setPref(k, v) { S.prefs[k] = v; localStorage.setItem('kb_prefs', JSON.stringify(S.prefs)); applyPrefs(); if (['wk', 'start', 'mine'].includes(k)) syncPush(); }
const since = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const ticketStub = (t) => h('article', { class: 'card stub' }, h('div', { class: 'stub-m' }, h('b', {}, t.teams.join(' v ')), h('span', {}, `${t.venue.name}, ${t.venue.city}`), h('span', {}, `${plural(t.qty, 'seat')}, ${t.standName}`)), h('div', { class: 'stub-r' }, h('b', {}, money(t.total)), h('span', { class: 'stub-ref' }, t.ref)));
function ticketRow(no) {
  const f = fixtureOf(no), [a, b] = f.teams;
  return h('div', { class: 'tk-card' }, h('div', { class: 'tk-top' }, twoLogos(f.teams), h('div', {}, h('b', {}, `${a.name} v ${b.name}`), h('small', {}, placeOf(no)))),
    h('div', { class: 'tk-end' }, etaEl(no), h('span', { class: 'tk-from' }, 'from ', h('b', {}, money(12))), h('a', { class: 'btn primary', href: `#/event/${no}/tickets`, 'aria-label': `Book ${a.name} v ${b.name}` }, 'Book')));
}
async function ticketsView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Tickets');
  if (!S.m) return v.replaceChildren(head, waiting());
  const mine = h('div', {}, S.user ? h('div', { class: 'skeleton', style: 'height:92px' }) : h('section', { class: 'card prompt-card' }, h('p', {}, 'Sign in to book seats and see your tickets here.'), h('button', { class: 'btn primary', onclick: () => openAuth('login') }, 'Sign in')));
  v.replaceChildren(head, mine, ...(off('tickets') ? [footNote('Booking is switched off right now.')] : [subHead('Upcoming matches'), listCard([1, 2, 3, 4, 5, 6].map((k) => ticketRow(liveNo() + k))), footNote('Demo bookings only. No payment is taken.')]));
  if (!S.user) return;
  if (!S.tickets) { try { S.tickets = (await api('/me/tickets')).tickets; } catch { S.tickets = []; } }
  if (tok !== S.nav) return;
  mine.replaceChildren(...(S.tickets.length ? S.tickets.map(ticketStub) : [emptyCard('No tickets yet. Pick a match below.')]));
}

/* ---------- account ---------- */
/* Tickets and Ask AI are not in the bottom bar, so Account links to them. */
const menuRow = (ico, title, sub, on) => { const kids = [h('span', { class: 'more-ico' }, icon(ico)), h('span', { class: 'li-m' }, h('b', {}, title), sub ? h('small', {}, sub) : null), chev()]; return typeof on === 'string' ? h('a', { class: 'li', href: on }, kids) : h('button', { class: 'li', type: 'button', onclick: on }, kids); };
const APP_VERSION = '1.3.0';
const LANGUAGES = [['en', 'English'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ']], THEMES = [['light', 'Light', 'The usual Krikbuzz look'], ['dark', 'Dark', 'Easier on the eyes at night'], ['auto', 'Same as my phone', 'Follows the light or dark setting of this device']];
/** The top of the menu: what there is to open. */
function moreCard() {
  const row = menuRow;
  return listCard(
    off('rankings') ? null : row('rank', 'Rankings', null, '#/rankings'),
    row('cal', 'Fixtures', null, '#/fixtures'),
    row('trophy', 'All Series', null, '#/series'),
    row('people', 'Following', null, '#/teams'),
    off('tickets') && !S.user ? null : row('ticket', 'Tickets', null, '#/tickets'),
    off('ask') ? null : row('ai', 'Ask AI', null, '#/ask'));
}
/** The lower half: settings and help. */
function appSettings() {
  const row = menuRow;
  return h('div', { class: 'app-set' }, subHead('App settings'), listCard(
    row('gear', 'Match Settings', null, '#/settings/match'),
    off('dark') ? null : row('contrast', 'App Theme', null, '#/settings/theme'),
    row('bell', 'Notification Settings', null, '#/settings/alerts'),
    off('lang') ? null : row('lang', 'Languages', null, '#/settings/language'),
    row('report', 'Report a Problem', null, '#/report'),
    row('shield', 'Terms & Privacy Policy', null, '#/terms'),
    S.user ? row('logout', 'Logout', null, signOut) : null), h('p', { class: 'app-v' }, `v ${APP_VERSION}`));
}
function safetyCard() {
  return h('div', {}, subHead('Account safety'), listCard(menuRow('lock', 'Change password', null, '#/password'), S.user.role === 'admin' ? null : !S.acct?.user.twoFactor && !S.acct?.twoFactorOpen ? h('div', { class: 'li soon' }, h('span', { class: 'more-ico' }, icon('shield')), h('span', { class: 'li-m' }, h('b', {}, 'Two-factor sign-in')), h('span', { class: 'soon-tag' }, 'Coming soon')) : off('twofa') && !S.acct?.user.twoFactor ? null : menuRow('shield', 'Two-factor sign-in', !S.acct ? null : S.acct.user.twoFactor ? 'On' : 'Off', '#/twofactor'), menuRow('logout', 'Sign out other devices', 'Keeps you signed in here only', signOutOthers), S.user.role === 'admin' ? null : menuRow('trash', 'Delete my account', null, '#/delete')));
}
/** The next matches, and the Tests coming up. */
function fixturesView() {
  const v = $('#view'), only = { mine: false }, box = h('div'), draw = () => {
    if (!S.m) return box.replaceChildren(waiting('the next matches'));
    const nos = Array.from({ length: 20 }, (_, i) => liveNo() + 1 + i).filter((n) => !only.mine || followsMatch(n));
    box.replaceChildren(...(nos.length ? nos.map(upcomingCard) : [emptyCard('None of the next 20 matches has a team you follow. ', h('a', { class: 'link', href: '#/teams' }, 'Follow a team'))]));
  };
  const tabs = [['All matches', false], ['My teams', true]].map(([t, mine]) => h('button', { type: 'button', 'aria-pressed': !mine, onclick: (e) => { only.mine = mine; tabs.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, t)), which = h('div', { class: 'segbar', role: 'group', 'aria-label': 'Which matches' }, tabs);
  v.replaceChildren(pageHead('Fixtures'), which, box, h('a', { class: 'btn more', href: '#/series' }, 'See all series')); draw();
}
/** Tell the person who runs the app that something is wrong. */
function reportView() {
  const v = $('#view'), text = h('textarea', { id: 'rpText', maxlength: '600', rows: '6', placeholder: 'What went wrong, and on which page?' }), say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Send report');
  const send = async (e) => {
    e.preventDefault(); say.hidden = true; if (!allGood([[text, text.value.trim().length < 5 && 'Write a few words about the problem first']])) return;
    go.disabled = true; try { await api('/problems', { method: 'POST', body: { text: text.value, page: S.cameFrom } }); v.replaceChildren(pageHead('Report a Problem'), h('section', { class: 'card welcome-c rp-done' }, h('h1', { tabindex: '-1' }, 'Thank you'), h('p', {}, 'Your report was sent. The person who runs Krikbuzz will read it.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'))); $('.rp-done h1').focus(); }
    catch (x) { say.textContent = x.message; say.hidden = false; go.disabled = false; }
  };
  v.replaceChildren(pageHead('Report a Problem'), h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, h('form', { class: 'signin-form', novalidate: true, onsubmit: send }, h('label', { for: 'rpText' }, 'What is the problem?'), text, h('p', { class: 'p-lead' }, 'Please don’t write passwords or phone numbers here.'), say, go))));
}
async function signOutOthers() {
  try { await api('/me/signout-others', { method: 'POST' }); toast('Every other device is signed out'); } catch (e) { toast(e.message); }
}

/** Says under the box itself what is wrong with it, with a red edge and a sign, also for screen readers. It goes as soon as the person types. */
function wrong(input, text) {
  const at = input.closest('.pass-box') ?? input, id = `${input.id}Err`, old = at.parentElement?.querySelector(`#${id}`), list = (input.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== id); old?.remove();
  if (!text) { if (old) input.removeAttribute('aria-invalid'); if (list.length) input.setAttribute('aria-describedby', list.join(' ')); else input.removeAttribute('aria-describedby'); return; }
  at.after(h('span', { class: 'f-err', id }, icon('report'), h('span', {}, text))); input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', [id, ...list].join(' ')); input.addEventListener('input', () => wrong(input, null), { once: true });
}
/** Checks every box at once. Marks all that are wrong, goes to the first and gives back whether all is well. */
function allGood(rules) { const bad = rules.filter(([input, text]) => { wrong(input, text || null); return text; }); bad[0]?.[0].focus(); return !bad.length; }
/** What the server refused goes under the box it is about; anything else in the line above the button. */
function refused(x, boxes, say) { const hit = !(/email/i.test(x.message) && /password/i.test(x.message)) && x.status !== 429 && boxes.find(([, about]) => about.test(x.message)); if (hit) { wrong(hit[0], x.message); hit[0].focus(); } else { say.textContent = tr(x.message); say.hidden = false; } }
const isEmail = (v) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(v.trim()), badEmail = (v) => (!v.trim() ? 'Enter your email address' : isEmail(v) ? '' : 'That is not a full email address. It looks like name@example.com'), badNew = (v) => (!v ? 'Choose a password' : v.length < 8 ? `Use at least 8 characters. This has ${v.length}` : ''), badCode = (v) => (/^\d{6}$/.test(v.replace(/\s/g, '')) ? '' : 'Type all 6 digits');
const badPhone = (v) => (!v.replace(/^\+\d{1,3}\s*$/, '').trim() ? 'Enter your mobile number' : /^\+[1-9]\d{7,14}$/.test(v.replace(/[\s\-().]/g, '')) ? '' : 'Start with the country code, like +91 98765 43210');

/** The user ID box, with a line under it that says whether it is still free while the person types. */
function idBox(id, onType = () => {}) {
  const rule = 'Letters, numbers and underscore, 3 to 20. You can’t change it later.', say = h('small', { class: 'id-say', id: `${id}Say`, role: 'status' }, rule); let timer = 0, turn = 0;
  const show = (t, how) => { say.textContent = t; say.className = `id-say ${how}`; input.setAttribute('aria-invalid', how === 'no'); };
  const input = h('input', { id, maxlength: '20', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'aria-describedby': `${id}Say`, oninput: () => {
    clearTimeout(timer); onType(); const v = input.value.trim(), mine = ++turn;
    if (/[^A-Za-z0-9_]/.test(v)) return show('Only letters, numbers and underscore can be used', 'no'); if (v.length < 3) return show(rule, '');
    show('Checking…', ''); timer = setTimeout(async () => { try { const r = await api(`/auth/user-id/${v}`); if (mine === turn) show(r.available ? `${v} is free` : r.message, r.available ? 'yes' : 'no'); } catch { if (mine === turn) show(rule, ''); } }, 350);
  } });
  return { input, say };
}
/** The menu: who you are on top, then where to go, then the settings. */
function accountView() {
  const v = $('#view'); setTitle('Account');
  const u = S.acct?.user ?? S.user, sub = !u ? 'Predict overs, chat and earn points' : u.email ? maskEmail(u.email) : u.phone ? maskPhone(u.phone) : u.role === 'admin' ? 'Admin' : 'See your details';
  const top = [u ? face('acc-av', u.name) : h('span', { class: 'acc-av', 'aria-hidden': 'true' }, icon('user')), h('span', { class: 'li-m' }, h('b', { class: 'acc-name' }, u ? document.createTextNode(u.name) : 'Sign in'), h('small', { class: 'acc-mail' }, sub)), chev()];
  v.replaceChildren(h('div', { class: 'acc' }, h('h1', { class: 'sr-only' }, 'Account'), h('section', { class: 'card' }, u ? h('a', { class: 'li me-row', href: '#/profile' }, top) : h('button', { class: 'li me-row', type: 'button', onclick: () => openAuth() }, top)), moreCard(), appSettings()));
  if (S.user && !S.acct) { const tok = S.nav; api('/me').then((d) => { S.acct = d; if (d.early !== S.early) { S.early = d.early; localStorage.setItem('kb_early', d.early ? '1' : '0'); paintNav(); applyPrefs(); } if (tok === S.nav) accountView(); }, () => {}); }
}
/** Your own details: name, contact, photo, points, password. */
async function profileView() {
  const v = $('#view'), tok = S.nav; if (!S.user) return openAuth();
  setTitle('Your details');
  let shown = false; // email and phone stay hidden until their owner taps Show
  const draw = () => {
    const u = S.acct?.user ?? S.user, st = S.acct?.stats;
    const rows = kvRows([['Name', u.name], ['User ID', u.username ?? '…'], ['Email', u.email ? (shown ? u.email : maskEmail(u.email)) : S.acct ? 'Not added' : '…'], ['Phone number', u.phone ? (shown ? u.phone : maskPhone(u.phone)) : S.acct ? 'Not added' : '…'], ['Member since', u.createdAt ? since(u.createdAt) : '—']]);
    const peek = u.email || u.phone ? h('button', { class: 'peek', type: 'button', 'aria-pressed': shown, onclick: () => { shown = !shown; draw(); $('.peek')?.focus({ preventScroll: true }); } }, icon(shown ? 'eye-off' : 'eye'), shown ? 'Hide' : 'Show') : null;
    const form = () => {
      const name = h('input', { id: 'eName', value: u.name, maxlength: '50', autocomplete: 'name' }), phone = h('input', { id: 'ePhone', value: u.phone || '', type: 'tel', inputmode: 'tel', maxlength: '20', autocomplete: 'tel', placeholder: '+91 98765 43210' });
      const err = h('p', { class: 'error', role: 'alert', hidden: true }), uid = u.usernameChosen === false && u.role !== 'admin' ? idBox('eUser', () => { err.hidden = true; }) : null;
      return h('form', { class: 'acc-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true; if (!allGood([[name, !name.value.trim() && 'Enter your name'], [phone, phone.value.trim() && badPhone(phone.value)]])) return;
        try { const r = await api('/me', { method: 'PATCH', body: { name: name.value, phone: phone.value, ...(uid?.input.value.trim() ? { username: uid.input.value } : {}) } }); S.acct = r; S.user = slimUser(r.user); localStorage.setItem('kb_user', JSON.stringify(S.user)); S.editing = false; paintAuth(); toast('Profile updated'); draw(); }
        catch (x) { refused(x, [[uid?.input ?? name, /user ID/i], [phone, /phone/i], [name, /name/i]], err); }
      } }, photoRow(), h('label', {}, 'Name', name), uid ? h('label', { for: 'eUser' }, 'User ID', uid.input) : null, uid?.say ?? null, h('label', {}, 'Mobile number (optional)', phone), err,
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn quiet', type: 'button', onclick: () => { S.editing = false; draw(); } }, 'Cancel')));
    };
    if (tok !== S.nav) return;
    v.replaceChildren(h('div', { class: 'acc' },
      h('section', { class: 'card acc-head' }, h('button', { class: 'av-btn', type: 'button', 'aria-label': S.photo ? 'Change your photo' : 'Add your photo', onclick: pickPhoto }, face('acc-av', u.name), h('span', { class: 'av-cam' }, icon('camera'))), h('div', { class: 'li-m' }, h('h1', { class: 'acc-name' }, document.createTextNode(u.name)), h('div', { class: 'acc-mail' }, u.email ? maskEmail(u.email) : u.phone ? maskPhone(u.phone) : ''), u.role === 'admin' ? h('span', { class: 'pillrole' }, 'Admin') : null),
        S.editing ? null : h('button', { class: 'btn', type: 'button', 'aria-label': 'Edit your details', onclick: () => { S.editing = true; draw(); $('#eName')?.focus(); } }, 'Edit')),
      tilesCard([['Predictions', st?.predictions], ['Points', st?.points], ['Exact', st?.exact]].map(([k, n]) => [n == null ? '–' : num(n), k])),
      u.usernameChosen === false && u.role !== 'admin' && !S.editing ? h('section', { class: 'card id-ask' }, h('div', {}, h('b', {}, 'Choose your user ID'), h('p', {}, `Yours is ${u.username} for now. Pick one that nobody else has.`)), h('button', { class: 'btn primary', type: 'button', onclick: () => { S.editing = true; draw(); $('#eUser')?.focus(); } }, 'Choose')) : null,
      subHead('Your details', S.editing ? null : peek), S.editing ? h('section', { class: 'card' }, form()) : rows,
      safetyCard(),
      h('div', { class: 'acc-end' }, h('button', { class: 'btn out', type: 'button', onclick: signOut }, icon('logout'), 'Sign out'))));
  };
  draw();
  try { S.acct = await api('/me'); if (tok === S.nav && !S.editing) draw(); } catch { /* signed out, or no connection */ }
}

const replayWelcome = () => { localStorage.removeItem('kb_welcome'); sessionStorage.removeItem('kb_boot'); location.reload(); };

/* ---------- change password, terms, privacy ---------- */
/** A password box with an eye button. hide() puts the dots back before the value is sent. */
function passBox(id, autocomplete) {
  const input = h('input', { id, type: 'password', autocomplete, maxlength: '128' });
  const set = (shown) => { input.type = shown ? 'text' : 'password'; eye.setAttribute('aria-label', shown ? 'Hide password' : 'Show password'); eye.replaceChildren(icon(shown ? 'eye-off' : 'eye')); };
  const eye = h('button', { class: 'eye', type: 'button', 'aria-label': 'Show password', onclick: () => set(input.type === 'password') }, icon('eye'));
  return { input, box: h('div', { class: 'pass-box' }, input, eye), hide: () => set(false) };
}
async function passwordView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Change password'), wrap = (...kids) => v.replaceChildren(head, h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, kids)));
  if (!S.user) return openAuth();
  if (!S.acct) { v.replaceChildren(head, skel('text')); try { S.acct = await api('/me'); } catch (e) { if (e.status === 401) return; if (tok === S.nav) v.replaceChildren(head, errBox('Couldn’t load your account.', passwordView)); return; } }
  if (tok !== S.nav) return;
  if (!S.acct.hasPassword) return wrap(h('p', { class: 'p-lead' }, S.user.role === 'admin' ? 'The admin password is set in the server settings, so it can’t be changed here.' : 'You sign in with a code or with Google, so this account has no password to change.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'));
  const cur = passBox('cPass', 'current-password'), nxt = passBox('nPass', 'new-password'), say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Change password');
  wrap(h('p', { class: 'p-lead' }, 'Use at least 8 characters. Every other device signed in to your account will be signed out.'),
    h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); say.hidden = true; if (!allGood([[cur.input, !cur.input.value && 'Enter the password you use now'], [nxt.input, badNew(nxt.input.value) || (nxt.input.value === cur.input.value && 'Choose one that is different from the old one')]])) return; go.disabled = true; cur.hide(); nxt.hide();
      try { await api('/me/password', { method: 'POST', body: { current: cur.input.value, next: nxt.input.value } }); toast('Password changed'); if (tok === S.nav) location.hash = '#/account'; }
      catch (x) { refused(x, [[nxt.input, /new password|characters|common|guess/i], [cur.input, /password/i]], say); go.disabled = false; }
    } }, h('label', { for: 'cPass' }, 'Current password'), cur.box, h('label', { for: 'nPass' }, 'New password'), nxt.box, say, go));
}
/** Turning two-factor sign-in on takes three small steps: scan, type a code, keep the backup codes. */
async function twoFactorView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Two-factor sign-in'), wrap = (...kids) => { if (tok === S.nav) v.replaceChildren(head, h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, kids))); };
  if (!S.user) return openAuth(); v.replaceChildren(head, skel('text'));
  try { S.acct = await api('/me'); } catch (e) { if (e.status === 401) return; if (tok === S.nav) v.replaceChildren(head, errBox('Couldn’t load your account.', twoFactorView)); return; }
  if (S.user.role === 'admin') return wrap(h('p', { class: 'p-lead' }, 'The admin turns this on in the admin panel, under Security.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'));
  const on = S.acct.user.twoFactor, secret = S.acct.hasPassword, pass = secret ? passBox('tPass', 'current-password') : null, say = h('p', { class: 'error', role: 'alert', hidden: true }), askPass = () => (pass ? [h('label', { for: 'tPass' }, 'Your password'), pass.box] : []), needPass = () => (pass ? [[pass.input, !pass.input.value && 'Enter your password']] : []);
  const code = h('input', { id: 'tCode', autocomplete: 'one-time-code', inputmode: on ? 'text' : 'numeric', maxlength: on ? '11' : '6' }), button = (t, cls = 'primary') => h('button', { class: `btn ${cls} block`, type: 'submit' }, t);
  const form = (go, rules, run, ...kids) => h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => { e.preventDefault(); say.hidden = true; if (!allGood(rules())) return; go.disabled = true; pass?.hide(); try { await run(); } catch (x) { refused(x, [[code.isConnected ? code : pass?.input ?? code, /code/i], [pass?.input ?? code, /password/i]], say); } go.disabled = false; } }, kids, say, go);
  if (on) return wrap(h('h1', {}, 'It is on'), h('p', { class: 'p-lead' }, 'Signing in asks for a code from your authenticator app. To turn it off, type a code from the app or one of your backup codes.'),
    form(button('Turn it off', 'danger'), () => [...needPass(), [code, !code.value.trim() && 'Type a code']], async () => { await api('/me/2fa/disable', { method: 'POST', body: { password: pass?.input.value, code: code.value } }); toast('Two-factor sign-in is off'); if (tok === S.nav) twoFactorView(); }, askPass(), h('label', { for: 'tCode' }, 'Code'), code));
  if (!S.acct.twoFactorOpen) return wrap(h('h1', {}, 'Coming soon'), h('p', { class: 'p-lead' }, 'Two-factor sign-in is not open yet.'), h('a', { class: 'btn block', href: '#/profile' }, 'Back to your details'));
  if (off('twofa')) return wrap(h('p', { class: 'p-lead' }, 'This part of Krikbuzz is switched off right now.'));
  wrap(h('h1', {}, 'A second lock for your account'), h('p', { class: 'p-lead' }, 'After your password, Krikbuzz asks for a 6-digit code that only your phone can make. Someone who learns your password still can’t get in. You need a free authenticator app, such as Google Authenticator or Microsoft Authenticator.'),
    form(button('Set it up'), needPass, async () => scan(await api('/me/2fa/start', { method: 'POST', body: { password: pass?.input.value } })), askPass()));
  const scan = (s) => {
    const pic = h('div', { class: 'qr', role: 'img', 'aria-label': 'QR code for your authenticator app' }); if (/^[Mhvz\d -]+$/.test(s.qr)) pic.innerHTML = `<svg viewBox="0 0 ${Number(s.size)} ${Number(s.size)}" shape-rendering="crispEdges"><path d="${s.qr}"/></svg>`;
    wrap(h('h1', {}, 'Scan this with the app'), h('p', { class: 'p-lead' }, 'In your authenticator app, add an account and point the camera here.'), pic, h('p', { class: 'p-lead' }, 'On this phone? ', h('a', { class: 'link', href: s.uri }, 'Open the app'), ' or type this key: ', h('b', { class: 'key' }, s.secret.match(/.{4}/g).join(' '))),
      form(button('Turn it on'), () => [[code, badCode(code.value)]], async () => { const r = await api('/me/2fa/enable', { method: 'POST', body: { code: code.value } }); S.acct = null; keep(r.codes); }, h('label', { for: 'tCode' }, 'The 6 digits the app shows'), code)); code.focus();
  };
  const keep = (codes) => {
    wrap(h('h1', { tabindex: '-1' }, 'Keep these backup codes'), h('p', { class: 'p-lead' }, 'It is on. If you lose your phone, one of these lets you in. Each works once, and they are shown only now.'), h('ol', { class: 'spare' }, codes.map((c) => h('li', {}, c))),
      h('button', { class: 'btn block', type: 'button', onclick: () => navigator.clipboard.writeText(codes.join('\n')).then(() => toast('Backup codes copied'), () => toast('Could not copy. Write them down')) }, 'Copy them'), h('a', { class: 'btn primary block', href: '#/account' }, 'I have saved them')); $('.signin-card h1').focus();
  };
}
async function deleteView() {
  const v = $('#view'), tok = S.nav, head = pageHead('Delete my account'), wrap = (...kids) => v.replaceChildren(head, h('div', { class: 'signin' }, h('section', { class: 'card signin-card' }, kids)));
  if (!S.user) return openAuth();
  if (!S.acct) { v.replaceChildren(head, skel('text')); try { S.acct = await api('/me'); } catch (e) { if (e.status === 401) return; if (tok === S.nav) v.replaceChildren(head, errBox('Couldn’t load your account.', deleteView)); return; } }
  if (tok !== S.nav) return;
  if (S.user.role === 'admin') return wrap(h('p', { class: 'p-lead' }, 'The admin account can’t be deleted.'), h('a', { class: 'btn block', href: '#/account' }, 'Back to Account'));
  const secret = S.acct.hasPassword, pass = secret ? passBox('dPass', 'current-password') : null, word = secret ? pass.input : h('input', { id: 'dWord', autocomplete: 'off', autocapitalize: 'characters', maxlength: '10' });
  const say = h('p', { class: 'error', role: 'alert', hidden: true }), go = h('button', { class: 'btn danger block', type: 'submit' }, 'Delete my account');
  wrap(h('p', { class: 'p-lead' }, 'This removes your name, email, phone number, photo, predictions, points, chat messages and tickets. Nobody else can use your user ID afterwards. It can’t be undone.'),
    h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); say.hidden = true; if (!allGood([[word, secret ? !word.value && 'Enter your password' : word.value.trim().toUpperCase() !== 'DELETE' && 'Type the word DELETE']])) return; go.disabled = true; pass?.hide();
      try { await api('/me', { method: 'DELETE', body: secret ? { password: word.value } : { confirm: word.value.trim().toUpperCase() } }); location.hash = '#/account'; signOut(); toast('Your account is deleted'); }
      catch (x) { refused(x, [[word, /password|confirm|delete/i]], say); go.disabled = false; }
    } }, h('label', { for: word.id }, secret ? 'Your password' : 'Type DELETE to confirm'), secret ? pass.box : word, say, go, h('a', { class: 'btn block', href: '#/account' }, 'Keep my account')));
}
/* Plain statements of what this app really does. Change them when the app changes. */
const LEGAL = {
  terms: ['Terms and Conditions', [
    ['What Krikbuzz is', 'Krikbuzz is a demo. Matches, players, scores, news stories and series tables are simulated, apart from one past match marked as real. Its ball-by-ball record comes from Cricsheet, under the Open Data Commons Attribution License 1.0. Team names are used only to make the demo easy to follow, and Krikbuzz is not connected to any team, league or cricket board.'],
    ['Tickets', 'Bookings are for show. No payment is taken, and a ticket does not let you into any real ground.'],
    ['Predictions', 'Predicting an over is free. Points have no cash value and there are no prizes. A prediction locks when the over starts.'],
    ['Your account', 'Keep your password and sign-in codes to yourself. You are responsible for what is done from your account. If you think someone else has your password, change it from Account.'],
    ['Chat', 'Be respectful. Abuse, threats, hate and sexual content are not allowed. Messages are checked automatically and can be blocked.'],
    ['Ask AI', 'Answers are written by a computer from the recorded balls. They can be wrong.'],
    ['Availability', 'The app is offered as it is. It can stop, change or lose saved data at any time.'],
  ]],
  privacy: ['Privacy Policy', [
    ['What we keep', 'Your name, your user ID, and the email or phone number you sign in with. We also keep your predictions, chat messages and demo ticket bookings, and a profile photo if you add one.'],
    ['How it is protected', 'Your email, phone number and photo are encrypted in our database. A photo is made smaller on your device first, which also removes the location saved in it. Your password is stored only as a scrambled hash that cannot be turned back into the password.'],
    ['Who can see it', 'Other fans can see your name, chat messages and leaderboard points. They never see your user ID, email, phone number or photo.'],
    ['What the admin can see', 'The person who runs Krikbuzz can see your name, your user ID, the day you joined and your chat messages, plus totals such as how many people are watching or how many seats are booked. The admin panel never shows an email, phone number, photo or password. The admin can remove a chat message, stop someone from chatting, or remove an account together with its predictions, messages, tickets and photo.'],
    ['Problem reports', 'If you use Report a Problem, we keep what you wrote, the page you came from and, if you are signed in, your name, so the person who runs Krikbuzz can fix it. It is encrypted, and it goes when your account is deleted.'],
    ['When the app breaks', 'If something in the app fails, it tells us which part of the code failed and on which page, so it can be fixed. That note has no name, email, phone number or internet address in it.'],
    ['What we do not collect', 'We do not ask for or keep your location, contacts, date of birth, address, or bank or card details, and we do not track you on other sites. Your internet address is used for a short time to stop spam and password guessing, and is not saved with your account. Totals such as the most searched players never record who searched.'],
    ['Services we use', 'If you sign in with a code, your email or phone number goes to the company that delivers it. If you use Google sign-in, Google handles that step. Chat messages and Ask AI questions can be sent to an AI service to be checked or answered, without your name, email or phone number. If you ask a question by voice, your browser turns the speech into text, and we only receive the text. The company that hosts the site handles the traffic to it. Team pictures and fonts can come from jsDelivr, a public delivery network, which sees your internet address like any site you open. An encrypted copy of our database is kept with a storage company, which cannot read it.'],
    ['On your device', 'Your sign-in is a cookie that only this site can use and no script can read. It is needed for signing in, and we use no other cookies for fans. The app also saves your name, the teams and players you follow and your settings in this browser. Signing out removes the sign-in. If you turn on match alerts, we keep the address and key your browser gives us for sending them, and, if you choose alerts only for what you follow, that list. They are not linked to your account.'],
    ['What we do not do', 'We do not show ads, and we do not sell your details.'],
    ['Your choices', 'You can change your name and phone number from Account at any time. You can also delete your account there. That removes your details, photo, predictions, chat messages and tickets at once. Your user ID is kept in a scrambled form, only so that nobody else can take it. Our encrypted copy keeps them until it is next replaced, which takes up to an hour.'],
  ]],
};
function legalView(which) {
  const [title, parts] = LEGAL[which];
  $('#view').replaceChildren(pageHead('Terms & Privacy Policy'), segBar('Terms or privacy', [['Terms', '#/terms', which === 'terms'], ['Privacy', '#/privacy', which === 'privacy']]), h('section', { class: 'card legal' }, h('h2', { class: 'legal-t' }, title), parts.map(([t, p]) => [h('h2', {}, t), h('p', {}, p)])));
}

/* ---------- sign in: Google, a code by email, or a code by phone ---------- */
const maskEmail = (e) => (e ? `${e.split('@')[0].slice(0, 1)}***@${e.split('@')[1]}` : '');
const maskPhone = (p) => (p ? (p.length <= 6 ? '••••' : `${p.slice(0, 3)}${'•'.repeat(p.length - 5)}${p.slice(-2)}`) : '');
function finishSignIn(r) {
  S.user = slimUser(r.user); S.acct = S.photo = null; localStorage.removeItem('kb_out'); localStorage.setItem('kb_user', JSON.stringify(S.user));
  paintAuth(); toast(`Welcome, ${r.user.name}`); loadPreds(); loadPhoto();
  const next = sessionStorage.getItem('kb_next') || '#/'; sessionStorage.removeItem('kb_next'); location.hash = next.startsWith('#/signin') ? '#/' : next; route(true);
}
let gsiLoad;
const loadGoogle = () => (gsiLoad ??= new Promise((ok, no) => { const sc = h('script', { src: 'https://accounts.google.com/gsi/client', async: true, onload: ok, onerror: () => { gsiLoad = null; no(new Error('Google did not load')); } }); document.head.append(sc); }));
async function signInView() {
  if (S.user) { location.hash = '#/account'; return; }
  const v = $('#view'), tok = S.nav; setTitle('Sign in'); let cfg = { google: null, email: false, phone: false };
  try { cfg = await api('/auth/config'); } catch {}
  if (tok !== S.nav) return;
  let step = 'choose', ch = null, to = '', timer = 0, ticket = null;
  /** Signed in, or, with two-factor on, half way: the code from the app comes next. */
  const welcomeIn = (r) => { if (!r.twoFactor) return finishSignIn(r); ticket = r.ticket; step = 'second'; draw(); };
  const box = h('div'), form = (kids) => h('section', { class: 'card signin-card' }, kids), look = () => h('a', { class: 'btn block', href: '#/' }, 'Look around first');
  const say = h('p', { class: 'error', role: 'alert', hidden: true });
  const fail = (m) => { say.textContent = m; say.hidden = false; };
  const draw = () => { clearInterval(timer); say.hidden = true; setTitle(step === 'second' ? 'Two-factor sign-in' : step !== 'code' ? 'Sign in' : ch === 'email' ? 'Check your email' : 'Check your phone'); box.replaceChildren(...(step === 'choose' ? choose() : [form({ password: passwordStep, target: targetStep, code: codeStep, second: secondStep }[step]())])); const f = box.querySelector('input'); if (f) f.focus(); };
  const choice = (label, sub, ico, on, ok) => h('button', { class: 'signin-opt', type: 'button', disabled: !ok, onclick: on }, h('span', { class: 'signin-ico' }, ico), h('span', {}, h('b', {}, label), h('small', {}, ok ? sub : 'Coming soon')), ok ? h('span', { class: 'chev', 'aria-hidden': 'true' }, '›') : null);
  /* A fresh deploy has no email, SMS or Google keys yet. Without this, nobody could sign in until they are added. */
  function passwordStep() {
    let making = false;
    const name = h('input', { id: 'pName', autocomplete: 'name', maxlength: '50' }), email = h('input', { id: 'pEmail', type: 'email', autocomplete: 'email', maxlength: '254' }), pw = passBox('pPass', 'current-password'), pass = pw.input;
    const uid = idBox('pUser', () => { say.hidden = true; }), nameRow = h('div', { hidden: true }, h('label', { for: 'pName' }, 'Name'), name, h('label', { for: 'pUser' }, 'User ID'), uid.input, uid.say), title = h('h1', {}, 'Sign in'), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    const swap = h('button', { class: 'btn quiet', type: 'button', onclick: () => { making = !making; nameRow.hidden = !making; say.hidden = true; for (const x of [name, uid.input, email, pass]) wrong(x, null); pass.autocomplete = making ? 'new-password' : 'current-password'; title.textContent = go.textContent = making ? 'Create account' : 'Sign in'; swap.textContent = making ? 'I already have an account' : 'Create a new account'; } }, 'Create a new account');
    return [title, h('p', { class: 'p-lead' }, 'Use your email and a password of at least 8 characters.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; if (!allGood([...(making ? [[name, !name.value.trim() && 'Enter your name'], [uid.input, uid.input.value.trim() && !/^[A-Za-z0-9_]{3,20}$/.test(uid.input.value.trim()) && 'Use 3 to 20 letters, numbers or underscores']] : []), [email, badEmail(email.value)], [pass, making ? badNew(pass.value) : !pass.value && 'Enter your password']])) return;
        go.disabled = true; pw.hide(); // back to dots before it is sent
        try { welcomeIn(await api(`/auth/${making ? 'signup' : 'login'}`, { method: 'POST', body: making ? { name: name.value, username: uid.input.value, email: email.value, password: pass.value } : { email: email.value, password: pass.value } })); }
        catch (x) { refused(x, [[uid.input, /user ID/i], [email, /email/i], [pass, /password/i], [name, /name/i]], say); go.disabled = false; }
      } }, nameRow, h('label', { for: 'pEmail' }, 'Email address'), email, h('label', { for: 'pPass' }, 'Password'), pw.box, say, go), swap, cfg.google || cfg.email || cfg.phone ? back('‹ Other ways to sign in', () => { step = 'choose'; draw(); }) : null].filter(Boolean);
  }
  function choose() {
    if (!cfg.google && !cfg.email && !cfg.phone) return [form(passwordStep()), h('section', { class: 'card soon-c', 'aria-label': 'More ways to sign in' }, [[h('b', { class: 'g-mark' }, 'G'), 'Google'], [icon('mail'), 'Email code'], [icon('phone'), 'Phone code']].map(([ico, t]) => h('div', { class: 'li soon' }, h('span', { class: 'more-ico' }, ico), h('span', { class: 'li-m' }, h('b', {}, t)), h('span', { class: 'soon-tag' }, 'Coming soon')))), look()];
    const g = h('div', { class: 'gslot' });
    const googleBtn = cfg.google ? g : choice('Continue with Google', 'Use your Google account', h('b', { class: 'g-mark' }, 'G'), () => {}, false);
    if (cfg.google) loadGoogle().then(() => {
      window.google.accounts.id.initialize({ client_id: cfg.google, callback: async ({ credential }) => { try { welcomeIn(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e) { fail(e.message); } } });
      window.google.accounts.id.renderButton(g, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(340, box.clientWidth - 40 || 320) });
    }).catch(() => { g.replaceChildren(h('p', { class: 'fine' }, 'Google sign-in could not load. Check your connection.')); });
    return [h('section', { class: 'card welcome-c' }, h('h1', {}, 'Welcome back'), h('p', {}, 'Sign in to predict overs, chat with fans and keep your tickets.')), h('section', { class: 'card' }, googleBtn,
      choice('Continue with email', 'We email you a 6-digit code', icon('mail'), () => { ch = 'email'; step = 'target'; draw(); }, cfg.email),
      choice('Continue with phone', 'We text you a 6-digit code', icon('phone'), () => { ch = 'phone'; step = 'target'; draw(); }, cfg.phone),
      choice('Use a password', 'Sign in with your email and password', icon('login'), () => { step = 'password'; draw(); }, true)), say, look()];
  }
  const back = (txt, on) => h('button', { class: 'btn quiet', type: 'button', onclick: on }, txt);
  function targetStep() {
    const email = ch === 'email', input = h('input', { id: 'sTarget', name: email ? 'email' : 'tel', type: email ? 'email' : 'tel', inputmode: email ? 'email' : 'tel', autocomplete: email ? 'email' : 'tel', maxlength: '60', required: true, placeholder: email ? 'you@gmail.com' : '+91 98765 43210', value: email ? '' : '+91 ' });
    const go = h('button', { class: 'btn primary block', type: 'submit' }, 'Send code');
    return [h('h1', {}, email ? 'Your email' : 'Your phone number'), h('p', { class: 'p-lead' }, email ? 'We will send a 6-digit code to this address.' : 'Include the country code. We will text you a 6-digit code.'),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: async (e) => {
        e.preventDefault(); say.hidden = true; if (!allGood([[input, email ? badEmail(input.value) : badPhone(input.value)]])) return; go.disabled = true; go.textContent = 'Sending…';
        try { const r = await api('/auth/otp/request', { method: 'POST', body: { channel: ch, target: input.value } }); to = { masked: r.to, target: input.value, resendIn: r.resendIn }; step = 'code'; draw(); }
        catch (x) { refused(x, [[input, /valid|number with/i]], say); go.disabled = false; go.textContent = 'Send code'; }
      } }, h('label', { for: 'sTarget' }, email ? 'Email address' : 'Mobile number'), input, say, go), back('‹ Other ways to sign in', () => { step = 'choose'; draw(); })];
  }
  function codeStep() {
    const input = h('input', { id: 'sCode', class: 'code-in', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: '6', 'aria-label': '6-digit code', placeholder: '••••••' });
    const go = h('button', { class: 'btn primary block', type: 'submit' }, 'Verify and sign in'), again = h('button', { class: 'btn quiet', type: 'button', disabled: true }, '');
    let left = to.resendIn; const tick = () => { again.disabled = left > 0; again.textContent = left > 0 ? `Send a new code in ${left}s` : 'Send a new code'; left = Math.max(0, left - 1); };
    tick(); timer = setInterval(tick, 1000);
    const verify = async () => {
      if (!allGood([[input, badCode(input.value)]])) return;
      say.hidden = true; go.disabled = true; go.textContent = 'Checking…';
      try { welcomeIn(await api('/auth/otp/verify', { method: 'POST', body: { channel: ch, target: to.target, code: input.value } })); }
      catch (x) { refused(x, [[input, /code is/i]], say); go.disabled = false; go.textContent = 'Verify and sign in'; input.select(); }
    };
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) verify(); });
    again.onclick = async () => { again.disabled = true; try { const r = await api('/auth/otp/request', { method: 'POST', body: { channel: ch, target: to.target } }); left = r.resendIn; toast('A new code is on its way'); } catch (x) { fail(x.message); } };
    return [h('h1', {}, 'Enter your code'), h('p', { class: 'p-lead' }, `We sent a 6-digit code to ${to.masked}. It works for 5 minutes.`),
      h('form', { class: 'signin-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); verify(); } }, input, say, go), again,
      back(`‹ Use a different ${ch === 'email' ? 'email' : 'number'}`, () => { step = 'target'; draw(); })];
  }
  function secondStep() {
    let spare = false; const input = h('input', { id: 'sSecond', class: 'code-in', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', 'aria-label': '6-digit code', placeholder: '••••••' }), lead = h('p', { class: 'p-lead' }, 'Open your authenticator app and type the 6 digits it shows for Krikbuzz.'), go = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    const swap = h('button', { class: 'btn quiet', type: 'button', onclick: () => { spare = !spare; wrong(input, null); say.hidden = true; input.value = ''; input.maxLength = spare ? 11 : 6; input.inputMode = spare ? 'text' : 'numeric'; input.placeholder = spare ? 'abcde-fghij' : '••••••'; input.setAttribute('aria-label', spare ? 'Backup code' : '6-digit code'); input.classList.toggle('long', spare); lead.textContent = spare ? 'Type one of the backup codes you saved when you turned this on. Each works once.' : 'Open your authenticator app and type the 6 digits it shows for Krikbuzz.'; swap.textContent = spare ? 'Use the app instead' : 'I don’t have my phone'; input.focus(); } }, 'I don’t have my phone');
    const check = async () => {
      if (go.disabled || !allGood([[input, spare ? !/^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(input.value.trim()) && 'A backup code has 10 letters and numbers' : badCode(input.value)]])) return; say.hidden = true; go.disabled = true;
      try { finishSignIn(await api('/auth/2fa', { method: 'POST', body: { ticket, code: input.value } })); } catch (x) { go.disabled = false; if (x.code === 'expired') { step = 'choose'; draw(); return fail(x.message); } refused(x, [[input, /that code/i]], say); input.select(); }
    };
    input.addEventListener('input', () => { if (!spare) { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) check(); } });
    return [h('h1', {}, 'Two-factor sign-in'), lead, h('form', { class: 'signin-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); check(); } }, input, say, go), swap, back('‹ Start again', () => { step = 'choose'; draw(); })];
  }
  v.replaceChildren(h('div', { class: 'signin' }, box)); draw();
}
/** The settings pages: match, theme, alerts and language. */
function settingsView(which) {
  const sw = (k, label, hint) => { const id = `pf-${k}`; return h('label', { class: 'li sw-row', for: id }, h('span', { class: 'li-m' }, h('b', {}, label), hint ? h('small', {}, hint) : null), h('input', { id, type: 'checkbox', role: 'switch', checked: S.prefs[k], onchange: (e) => setPref(k, e.target.checked) })); };
  const size = (k, t) => h('button', { type: 'button', class: 'inns-b', 'aria-pressed': S.prefs.text === k, onclick: (e) => { setPref('text', k); e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, t);
  const choice = (name, list, now, on) => h('fieldset', { class: 'card pick-one' }, h('legend', { class: 'sr-only' }, name), list.map(([k, t, hint]) => h('label', { class: 'li' }, h('span', { class: 'li-m' }, h('b', { lang: name === 'Languages' ? k : null }, t), hint ? h('small', {}, hint) : null), h('input', { type: 'radio', name: 'pick', value: k, checked: k === now, onchange: () => on(k) }))));
  const pages = {
    match: () => [pageHead('Match Settings'), listCard(sw('sound', 'Sound and vibration', 'On a wicket, four or six'), menuRow('replay', 'Show welcome screen', null, replayWelcome)), subHead('Text size'), h('div', { class: 'innsw', role: 'group', 'aria-label': 'Text size' }, size('normal', 'Normal'), size('large', 'Large'))],
    theme: () => [pageHead('App Theme'), choice('App Theme', THEMES, S.prefs.theme, (k) => setPref('theme', k))],
    alerts: () => [pageHead('Notification Settings'),
      listCard(h('label', { class: 'li sw-row', for: 'pf-on' }, h('span', { class: 'li-m' }, h('b', {}, 'Turn on notifications'), h('small', {}, 'Off means nothing below is sent')), h('input', { id: 'pf-on', type: 'checkbox', role: 'switch', checked: alertsOn(), onchange: async (e) => { const el = e.target; el.checked = await setAlerts(el.checked); } })),
        sw('wk', 'Wickets'), sw('ms', 'Milestones', 'A batter reaching 25, 50 or 100'), sw('start', 'Match start'), sw('pl', 'Players I follow', 'When they start a match, reach a milestone, take a wicket or get out'), sw('mine', 'Only what I follow', S.follow.length || S.followP.length ? 'Skip matches without my teams or players' : 'Follow a team or player first')),
      listCard(menuRow('bell', 'Send a test alert', 'Checks that alerts reach this device', async (e) => { const b = e.currentTarget, say = $('#testSay'); b.disabled = true; say.hidden = false; say.textContent = tr('Sending…'); say.textContent = tr(await testAlert()); b.disabled = false; const on = $('#pf-on'); if (on) on.checked = alertsOn(); })), h('p', { id: 'testSay', class: 'test-say', role: 'status', hidden: true }),
      footNote('Wickets and match starts can arrive even when Krikbuzz is closed. The rest arrive while it is open.')],
    language: () => [pageHead('Languages'), choice('Languages', LANGUAGES, WORDS ? LANG : 'en', (k) => { setPref('lang', k); location.reload(); }), footNote('Changes the menus, headings and buttons. Player names, commentary and news stay in English.')],
  };
  $('#view').replaceChildren(h('div', { class: 'settings' }, pages[which]()));
}
export { signInView, accountView, profileView, passwordView, twoFactorView, deleteView, legalView, settingsView, reportView, ticketsView, fixturesView };
