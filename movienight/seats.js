/* Movie night seat picker. Reusable on any invite page:
   <div id="seats" data-event="EVENT_ID" data-api="WEB_APP_URL"></div>
   <script src="/movienight/seats.js"></script>
   The guest code comes from the link's #hash. Theme with --seat-ink, --seat-accent, --seat-panel, --seat-taken.
   Optional data-saved sets the message shown after a successful save; data-word renames a seat (e.g. cryo-pod);
   data-declined sets the message shown to a guest who tapped Can't make it.
   Fires seats:event {status, start:{y,m,d,h,mi}, ...} and seats:guest {name, ...} so the page can update itself. */
(function () {
  const root = document.getElementById('seats');
  if (!root) return;
  const API = root.dataset.api;
  const EVENT = root.dataset.event;
  const code = decodeURIComponent((location.hash || '').slice(1)).trim();
  const W = root.dataset.word || 'seat';
  const Wn = n => n === 1 ? W : W + 's';
  const Wc = W.charAt(0).toUpperCase() + W.slice(1);

  const css = document.createElement('style');
  css.textContent = [
    '.sp{color:var(--seat-ink,#2b1606)}',
    '.sp-left{font-size:15px;margin:0 0 14px}',
    '.sp-row{display:grid;grid-template-columns:minmax(0,1fr) repeat(var(--per,4),minmax(46px,64px)) minmax(0,1fr);gap:10px;align-items:center;margin-bottom:10px}',
    '.sp-row.back{margin-top:16px}',
    '.sp-mid{grid-column:2 / span var(--per,4)}',
    '.sp-screen{height:10px;border-radius:50% 50% 0 0/100% 100% 0 0;background:var(--seat-ink,#2b1606);opacity:.75}',
    '.sp-screen-l{text-align:center;font-size:13px;margin:6px 0 6px;opacity:.8}',
    '.sp-rl{font-size:14px;justify-self:end;white-space:nowrap}',
    '@media (max-width:480px){.sp-rw{display:none}}',
    '.sp-seat{min-height:48px;min-width:0;padding:0;border-radius:10px 10px 6px 6px;border:2px solid var(--seat-ink,#2b1606);background:var(--seat-panel,rgba(255,255,255,.35));color:var(--seat-ink,#2b1606);font-family:inherit;font-weight:600;font-size:15px;line-height:1;cursor:pointer}',
    '.sp-seat:focus-visible{outline:3px solid #fff;outline-offset:2px}',
    '.sp-seat.sel{background:var(--seat-ink,#2b1606);color:var(--seat-accent,#f6d27a)}',
    '.sp-seat.taken{background:var(--seat-taken,rgba(43,22,6,.18));border-style:dashed;cursor:not-allowed;opacity:.6}',
    '.sp-seat[disabled]{cursor:default}',
    '.sp-msg{min-height:1.5em;font-size:15px;margin:12px 0 0}',
    '.sp-btn{min-height:44px;padding:0 20px;border-radius:999px;border:0;background:var(--seat-ink,#2b1606);color:var(--seat-accent,#f6d27a);font-family:inherit;font-weight:500;font-size:16px;line-height:1;cursor:pointer;margin-top:12px}',
    '.sp-btn[disabled]{opacity:.45;cursor:default}',
    '.sp-key{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;margin:6px 0 0}',
    '.sp-key i{display:inline-block;width:14px;height:14px;border-radius:4px;border:2px solid var(--seat-ink,#2b1606);vertical-align:-2px;margin-right:6px}',
    '.sp-key .k2{background:var(--seat-ink,#2b1606)}.sp-key .k3{border-style:dashed;opacity:.6}',
    '.sp-f{display:block;font-size:14px;margin:16px 0 0}',
    '.sp-f input{display:block;width:100%;max-width:360px;min-height:44px;margin-top:4px;padding:0 12px;border-radius:8px;border:2px solid var(--seat-ink,#2b1606);background:var(--seat-panel,rgba(255,255,255,.5));color:var(--seat-ink,#2b1606);font-family:inherit;font-size:16px}',
    '.sp-c{display:flex;align-items:center;gap:8px;font-size:15px;margin-top:10px;min-height:32px}',
    '.sp-c input{width:20px;height:20px;accent-color:var(--seat-ink,#2b1606)}',
    '.sp-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px}',
    '.sp-no{min-height:44px;padding:0 4px;border:0;background:none;color:var(--seat-ink,#2b1606);font-family:inherit;font-size:15px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;margin-top:12px;opacity:.85}',
    '.sp-no.alt{min-height:44px;padding:0 20px;border-radius:999px;border:2px solid var(--seat-ink,#2b1606);text-decoration:none;opacity:1}',
    '.sp-ask{margin:14px 0 0;padding:12px 14px;border:2px dashed var(--seat-ink,#2b1606);border-radius:10px}',
    '.sp-ask p{margin:0}'
  ].join('\n');
  document.head.appendChild(css);

  let state = null;
  let picked = new Set();
  let busy = false;
  let email = '';
  let notify = false;
  let asking = false;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mine = () => Object.keys(state.seats).filter(k => state.seats[k].mine);

  function dirty() {
    const g = state.guest;
    return [...picked].sort().join() !== mine().sort().join() || email.trim() !== g.email || notify !== g.notify;
  }

  function saveLabel() {
    if (!picked.size) return mine().length ? 'Release my ' + Wn(2) : 'Save';
    return 'Save my ' + picked.size + ' ' + Wn(picked.size);
  }

  function render(msg) {
    if (!state) {
      root.innerHTML = '<p class="sp-msg">' + esc(msg || 'Loading seats…') + '</p>';
      return;
    }
    const ev = state.event;
    const g = state.guest;
    const canEdit = !!g && ev.open;
    if (ev.status === 'canceled') {
      root.innerHTML = '<div class="sp"><p class="sp-msg">' + esc(msg || 'This night has been canceled, so ' + Wn(2) + ' are no longer available. Thanks for reserving.') + '</p></div>';
      return;
    }
    let html = '<div class="sp"><p class="sp-left"><b>' + state.left + ' of ' + state.total + '</b> ' + Wn(2) + ' left</p>';
    html += '<div class="sp-row" style="--per:' + ev.perRow + '"><span></span><div class="sp-mid"><div class="sp-screen" aria-hidden="true"></div><p class="sp-screen-l">Screen</p></div><span></span></div>';
    for (let r = 0; r < ev.rows; r++) {
      const letter = String.fromCharCode(65 + r);
      html += '<div class="sp-row' + (r > 0 ? ' back' : '') + '" style="--per:' + ev.perRow + '"><span class="sp-rl"><span class="sp-rw">Row </span>' + letter + '</span>';
      for (let s = 1; s <= ev.perRow; s++) {
        const id = letter + s;
        const taken = state.seats[id] && !state.seats[id].mine;
        const sel = picked.has(id);
        const cls = 'sp-seat' + (sel ? ' sel' : '') + (taken ? ' taken' : '');
        const label = id + (taken ? ', taken' : sel ? ', yours' : ', open');
        html += '<button type="button" class="' + cls + '" data-seat="' + id + '" aria-pressed="' + sel + '" aria-label="' + label + '"' +
          (taken || !canEdit ? ' disabled' : '') + '>' + id + '</button>';
      }
      html += '<span></span></div>';
    }
    html += '<div class="sp-key"><span><i></i>Open</span><span><i class="k2"></i>Yours</span><span><i class="k3"></i>Taken</span></div>';
    if (canEdit) {
      html += '<label class="sp-f">Email for updates (optional)<input id="sp-email" type="email" autocomplete="email" value="' + esc(email) + '"></label>';
      html += '<label class="sp-c"><input id="sp-notify" type="checkbox"' + (notify ? ' checked' : '') + '> Notify me of changes to this night</label>';
      if (asking) {
        const held = mine().length ? 'release your ' + Wn(mine().length) + ' (' + mine().sort().join(', ') + ') and ' : '';
        html += '<div class="sp-ask"><p>Can’t make it? This will ' + held + 'let the host know.</p><div class="sp-acts">' +
          '<button type="button" class="sp-btn" id="sp-no-yes"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Sending…' : 'Yes, I can’t make it') + '</button>' +
          '<button type="button" class="sp-no alt" id="sp-no-cancel">Never mind</button></div></div>';
      } else {
        html += '<div class="sp-acts"><button type="button" class="sp-btn" id="sp-save"' + (dirty() && !busy ? '' : ' disabled') + '>' + (busy ? 'Saving…' : saveLabel()) + '</button>';
        if (g.rsvp !== 'no') html += '<button type="button" class="sp-no" id="sp-no">Can’t make it</button>';
        html += '</div>';
      }
    }
    let note = msg;
    if (!note) {
      if (!g) note = code ? 'This link isn’t on the guest list. Check the link from your invite.' : 'Seats are by invitation. Open the personal link from your invite to choose yours.';
      else if (ev.status === 'postponed') note = mine().length ? 'This night is postponed. Your ' + Wn(2) + ' (' + mine().sort().join(', ') + ') are held until the new date is set.' : 'This night is postponed. ' + Wc + ' changes are paused until the new date is set.';
      else if (!ev.open) note = mine().length ? Wc + ' requests are closed. Your ' + Wn(2) + ': ' + mine().sort().join(', ') + '.' : Wc + ' requests are closed.';
      else if (g.rsvp === 'no' && !mine().length) note = root.dataset.declined || 'Got it, you can’t make it. The host has been told. Changed your mind? Pick a ' + W + ' and save.';
      else if (mine().length) note = 'You’re in ' + Wn(mine().length) + ' ' + mine().sort().join(', ') + '. Change them any time before the night.';
      else note = 'Pick up to ' + g.maxSeats + ' ' + Wn(g.maxSeats) + ', then save.';
    }
    html += '<p class="sp-msg" role="status">' + esc(note) + '</p></div>';
    root.innerHTML = html;
  }

  function apply(data) {
    if (!data || !data.ok) {
      render((data && data.error) || 'Couldn’t load seats. Try refreshing.');
      return false;
    }
    state = data;
    picked = new Set(mine());
    root.dispatchEvent(new CustomEvent('seats:event', { bubbles: true, detail: state.event }));
    if (state.guest) { email = state.guest.email || ''; notify = !!state.guest.notify; }
    if (state.guest) root.dispatchEvent(new CustomEvent('seats:guest', { bubbles: true, detail: state.guest }));
    return true;
  }

  async function load() {
    try {
      const res = await fetch(API + '?event=' + encodeURIComponent(EVENT) + '&code=' + encodeURIComponent(code));
      if (apply(await res.json())) render();
    } catch (e) {
      render('Couldn’t load seats. Try refreshing.');
    }
  }

  root.addEventListener('click', async e => {
    const seat = e.target.closest('[data-seat]');
    if (seat && state && state.guest) {
      const id = seat.dataset.seat;
      if (picked.has(id)) picked.delete(id);
      else if (picked.size < state.guest.maxSeats) picked.add(id);
      else { render('Your invite covers ' + state.guest.maxSeats + ' ' + Wn(state.guest.maxSeats) + '. Tap one of yours to swap it.'); return; }
      render();
      return;
    }
    if (e.target.id === 'sp-no') { asking = true; render(); return; }
    if (e.target.id === 'sp-no-cancel') { asking = false; render(); return; }
    if (e.target.id === 'sp-no-yes' && !busy) {
      busy = true;
      render();
      try {
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ event: EVENT, code: code, seats: [], rsvp: 'no', email: email.trim(), notify: notify })
        });
        const data = await res.json();
        busy = false;
        asking = false;
        if (data.ok) { apply(data); render(); }
        else { await load(); render(data.error); }
      } catch (err) {
        busy = false;
        render('Couldn’t send. Check your connection and try again.');
      }
      return;
    }
    if (e.target.id === 'sp-save' && !busy) {
      if (notify && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { render('Add a valid email so we can notify you.'); return; }
      busy = true;
      render();
      try {
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ event: EVENT, code: code, seats: [...picked], email: email.trim(), notify: notify })
        });
        const data = await res.json();
        busy = false;
        if (data.ok) {
          apply(data);
          render(picked.size ? (root.dataset.saved || 'Saved. See you there.') : 'Saved. No ' + Wn(2) + ' held right now.');
        } else {
          await load();
          render(data.error);
        }
      } catch (err) {
        busy = false;
        render('Couldn’t save. Check your connection and try again.');
      }
    }
  });

  root.addEventListener('input', e => {
    if (e.target.id === 'sp-email') email = e.target.value;
    if (e.target.id === 'sp-notify') notify = e.target.checked;
    const b = document.getElementById('sp-save');
    if (b && state && state.guest) b.disabled = busy || !dirty();
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'sp-notify') {
      notify = e.target.checked;
      const b = document.getElementById('sp-save');
      if (b) b.disabled = busy || !dirty();
    }
  });

  render();
  load();
})();
