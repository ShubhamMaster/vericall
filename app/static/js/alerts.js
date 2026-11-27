/* VeriCall Studio - alert centre.
 *   VC.alerts.notify(...)    pop-up card (info / warn / danger) with de-duplication and a cool-down
 *   VC.alerts.critical(...)  modal dialog that must be acknowledged (deepfake alarm, camera blocked, server lost)
 *   VC.alerts.tracker()      turns a per-frame issue list into stable pop-ups (appear after N frames, clear after M)
 *   VC.alerts.fromError(e)   friendly pop-up for a failed API call
 *   VC.alerts.mountLog(el)   alert log with sound switch and CSV export
 * Everything is kept in the browser; nothing is sent anywhere. */
(function () {
  const esc = VC.esc;
  const ICON = { info: "ℹ", warn: "⚠", danger: "⛔" };
  const A = { log: [], active: new Map(), last: new Map(), sound: localStorage.getItem("vc_sound") !== "off", _modal: null, _queue: [] };
  VC.alerts = A;
  let root = null, ac = null;
  const hhmmss = (d) => d.toTimeString().slice(0, 8);

  function ensureRoot() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement("div"); root.id = "alerts"; root.setAttribute("aria-live", "polite");
    document.body.appendChild(root); return root;
  }

  // ------------------------------------------------------------------ sound
  A.setSound = (on) => { A.sound = !!on; try { localStorage.setItem("vc_sound", on ? "on" : "off"); } catch (e) { /* private mode */ } document.dispatchEvent(new CustomEvent("vc-alert-log")); };
  A.beep = (kind) => {
    if (!A.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      const seq = kind === "danger" ? [[880, 0], [660, 0.2], [880, 0.4]] : [[620, 0]];
      seq.forEach(([f, t]) => {
        const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + t;
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.18);
      });
    } catch (e) { /* audio is optional */ }
  };

  // ------------------------------------------------------------------ log
  function record(level, code, title, detail, source) {
    A.log.unshift({ time: new Date(), level, code, title, detail: detail || "", source: source || "" });
    if (A.log.length > 200) A.log.pop();
    document.dispatchEvent(new CustomEvent("vc-alert-log"));
  }
  A.clearLog = () => { A.log = []; document.dispatchEvent(new CustomEvent("vc-alert-log")); };
  A.exportCsv = () => {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [["time", "level", "code", "title", "detail", "source"].join(",")].concat(
      A.log.slice().reverse().map((e) => [e.time.toISOString(), e.level, e.code, q(e.title), q(e.detail), e.source].join(",")));
    const url = URL.createObjectURL(new Blob([rows.join("\r\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "vericall_alert_log.csv"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  A.mountLog = (el) => {
    const draw = () => {
      el.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 style="margin:0">Alert log <span class="pill">${A.log.length}</span></h3>
        <span class="row" style="gap:6px"><button class="btn sm" id="al-snd" aria-pressed="${A.sound}" title="Play a sound for critical alerts">${A.sound ? "🔊 Sound on" : "🔇 Sound off"}</button>
        <button class="btn sm" id="al-csv" ${A.log.length ? "" : "disabled"}>⭳ CSV</button><button class="btn sm" id="al-clr" ${A.log.length ? "" : "disabled"}>Clear</button></span></div>
        ${A.log.length ? `<div class="alog">${A.log.slice(0, 60).map((e) => `<div class="alrow ${e.level}"><span class="mono">${hhmmss(e.time)}</span><span><b>${esc(e.title)}</b>${e.detail ? `<span class="muted"> – ${esc(e.detail.length > 140 ? e.detail.slice(0, 137) + "…" : e.detail)}</span>` : ""}</span></div>`).join("")}</div>`
          : '<p class="muted" style="margin:0">No alerts yet. Problems with light, focus, framing, resolution and every alarm are listed here.</p>'}`;
      el.querySelector("#al-snd").onclick = () => { A.setSound(!A.sound); if (A.sound) A.beep("warn"); };
      el.querySelector("#al-csv").onclick = A.exportCsv;
      el.querySelector("#al-clr").onclick = A.clearLog;
    };
    document.addEventListener("vc-alert-log", draw); draw();
    return () => document.removeEventListener("vc-alert-log", draw);
  };

  // ------------------------------------------------------------------ pop-up cards
  function cardHtml(o, level) {
    return `<div class="aico" aria-hidden="true">${ICON[level]}</div><div class="abody"><div class="atitle">${esc(o.title)}</div>
      ${o.body ? `<div class="atext">${esc(o.body)}</div>` : ""}${o.action ? `<div class="aact">▸ ${esc(o.action)}</div>` : ""}</div>
      <button class="aclose" aria-label="Dismiss alert">×</button>`;
  }
  function removeCard(entry, cooldown) {
    clearTimeout(entry.timer);
    if (cooldown) A.last.set(entry.code, Date.now());
    A.active.delete(entry.code);
    entry.el.classList.add("leaving");
    setTimeout(() => entry.el.remove(), 220);
  }
  /** o: {code, level, title, body, action, ttl (ms, 0 = stay), cooldown (ms), source} -> entry, or null when suppressed */
  A.notify = (o) => {
    const code = o.code || o.title, level = o.level || "warn", sig = o.title + "|" + (o.body || "");
    const cur = A.active.get(code);
    if (cur) {                                           // already on screen: refresh the numbers, do not pop up again
      if (cur.sig !== sig) { cur.sig = sig; cur.el.innerHTML = cardHtml(o, level); cur.el.querySelector(".aclose").onclick = () => removeCard(cur, true); }
      return cur;
    }
    if (Date.now() - (A.last.get(code) || 0) < (o.cooldown == null ? 30000 : o.cooldown)) return null;
    const el = document.createElement("div"); el.className = `acard ${level}`; el.setAttribute("role", level === "info" ? "status" : "alert"); el.innerHTML = cardHtml(o, level);
    const r = ensureRoot(); r.prepend(el);
    while (r.children.length > 4) { const old = [...r.children].reverse().find((c) => !c.classList.contains("danger")) || r.lastElementChild; old.remove(); for (const [k, v] of A.active) if (v.el === old) A.active.delete(k); }
    const entry = { code, el, sig, timer: null };
    const ttl = o.ttl != null ? o.ttl : level === "info" ? 7000 : level === "warn" ? 14000 : 0;
    if (ttl) entry.timer = setTimeout(() => removeCard(entry, true), ttl);
    el.querySelector(".aclose").onclick = () => removeCard(entry, true);
    A.active.set(code, entry);
    record(level, code, o.title, o.body, o.source);
    if (level === "danger") A.beep("danger"); else if (level === "warn") A.beep("warn");
    return entry;
  };
  A.resolve = (code) => { const e = A.active.get(code); if (e) removeCard(e, false); };
  A.resolveAll = () => { for (const e of [...A.active.values()]) removeCard(e, false); A.last.clear(); };

  // ------------------------------------------------------------------ modal dialog
  /** o: {code, level, title, body, facts:[[k,v]], steps:[..], actions:[{label, primary, onClick}], source} */
  A.critical = (o) => {
    if (A._modal && A._modal.code === o.code) return;
    if (A._modal) { A._queue.push(o); return; }
    const level = o.level || "danger", back = document.createElement("div"); back.className = "modal-back";
    const actions = (o.actions && o.actions.length ? o.actions : [{ label: "Acknowledge", primary: true }]);
    back.innerHTML = `<div class="modal ${level}" role="alertdialog" aria-modal="true" aria-labelledby="amt" aria-describedby="amb">
      <div class="mhead"><div class="mico" aria-hidden="true">${ICON[level]}</div><h2 id="amt">${esc(o.title)}</h2></div>
      <p id="amb">${esc(o.body || "")}</p>
      ${o.facts && o.facts.length ? `<dl class="kv">${o.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
      ${o.steps && o.steps.length ? `<div class="msteps"><b>What to do</b><ol class="clean">${o.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>` : ""}
      <div class="row mact">${actions.map((a, i) => `<button class="btn ${a.primary ? "primary" : ""}" data-i="${i}">${esc(a.label)}</button>`).join("")}</div></div>`;
    const prev = document.activeElement, modal = back.firstElementChild;
    const close = () => {
      document.removeEventListener("keydown", onKey); back.remove(); A._modal = null;
      document.body.classList.remove("modal-open");
      if (prev && prev.focus) { try { prev.focus(); } catch (e) { /* element gone */ } }
      const next = A._queue.shift(); if (next) A.critical(next);
    };
    const onKey = (e) => {
      if (e.key === "Escape" && level !== "danger") { close(); return; }
      if (e.key !== "Tab") return;
      const f = [...modal.querySelectorAll("button")]; if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    modal.querySelectorAll("button").forEach((b) => { b.onclick = () => { const a = actions[+b.dataset.i]; close(); if (a.onClick) a.onClick(); }; });
    back.addEventListener("pointerdown", (e) => { if (e.target === back && level !== "danger") close(); });
    document.addEventListener("keydown", onKey); document.body.appendChild(back); document.body.classList.add("modal-open");
    A._modal = { code: o.code, close };
    (modal.querySelector(".btn.primary") || modal.querySelector("button")).focus();
    record(level, o.code, o.title, o.body, o.source); A.beep(level === "danger" ? "danger" : "warn");
  };
  A.closeModal = (code) => { if (A._modal && (!code || A._modal.code === code)) A._modal.close(); A._queue = A._queue.filter((q) => code && q.code !== code); };

  // ------------------------------------------------------------------ per-frame issues -> stable pop-ups
  /** A condition must persist for `need` consecutive frames before it pops up and be absent `clearAfter` frames to clear. */
  A.tracker = (opts = {}) => {
    const need = Object.assign({ no_face: 6 }, opts.need), dflt = opts.defaultNeed || 3, clearAfter = opts.clearAfter || 8;
    const cnt = {}, miss = {}, shown = new Set();
    return {
      update(issues) {
        const seen = new Set();
        issues.forEach((i) => {
          seen.add(i.code); cnt[i.code] = (cnt[i.code] || 0) + 1; miss[i.code] = 0;
          if (cnt[i.code] >= (need[i.code] || dflt)) { A.notify({ code: "cond-" + i.code, level: i.level, title: i.title, body: i.detail, action: i.action, cooldown: 60000, source: "camera" }); shown.add(i.code); }
        });
        Object.keys(cnt).forEach((c) => {
          if (seen.has(c)) return;
          miss[c] = (miss[c] || 0) + 1;
          if (miss[c] >= clearAfter) { cnt[c] = 0; A.resolve("cond-" + c); shown.delete(c); }
        });
      },
      reset() { Object.keys(cnt).forEach((c) => { cnt[c] = 0; A.resolve("cond-" + c); }); shown.clear(); },
    };
  };

  // ------------------------------------------------------------------ failed API calls
  A.fromError = (e, what) => {
    const s = e && e.status, msg = (e && e.message) || "Unknown error";
    const m = !s ? ["Server not reachable", "VeriCall could not contact the local server.", "Check that the server window (run.bat) is still open, then try again."]
      : s === 503 ? ["Live engine not ready", msg, "Copy the trained .pt files into the weights folder and press Check again."]
      : s === 413 ? ["File is too large", msg, "Trim the clip or lower its quality so it is under 100 MB."]
      : s === 415 ? ["Unsupported file type", msg, "Use MP4, MOV, AVI, MKV or WebM for video and JPEG, PNG or WebP for images."]
      : s === 422 ? ["The file could not be read", msg, "The file may be damaged. Re-export it as MP4 (H.264) and try again."]
      : s === 404 ? ["Not found", msg, "Reload the page and choose a model again."]
      : ["Request failed", msg, "Try again; if it keeps failing, check the server window for details."];
    A.notify({ code: "err-" + (s || "net"), level: "danger", title: (what ? what + ": " : "") + m[0], body: m[1], action: m[2], ttl: 15000, cooldown: 3000, source: "api" });
  };

  // ------------------------------------------------------------------ server heartbeat
  A.startHeartbeat = () => {
    let fails = 0, down = false;
    const down1 = () => {
      down = true; VC.refreshChip();
      A.critical({ code: "server-down", title: "Server not reachable", body: "The browser lost contact with the VeriCall server. Live detection and uploads will not work until it is back.",
        steps: ["Check that the server window (run.bat or the uvicorn command) is still open.", "If it closed, start it again and wait a few seconds.", "This page reconnects automatically."],
        actions: [{ label: "Retry now", primary: true, onClick: () => check() }, { label: "Dismiss" }], source: "system" });
    };
    const check = async () => {
      try {
        const r = await fetch("/api/health", { cache: "no-store" }); if (!r.ok) throw new Error("bad status");
        fails = 0;
        if (down) { down = false; A.closeModal("server-down"); A.notify({ code: "server-up", level: "info", title: "Connection restored", body: "The VeriCall server is reachable again.", ttl: 5000, cooldown: 0, source: "system" }); VC.refreshChip(); }
      } catch (e) { fails++; if (fails >= 2 && !down) down1(); }
    };
    setInterval(() => { if (!document.hidden) check(); }, 15000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
    window.addEventListener("offline", () => { fails = 2; if (!down) down1(); });
    window.addEventListener("online", check);
  };
})();
