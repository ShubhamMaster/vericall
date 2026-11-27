/* VeriCall Studio - core: API client, hash router, tooltips, shared helpers. */
(function () {
  const esc = Charts.esc;
  const VC = {
    pages: {}, _cache: {}, _cur: null, esc,
    pct: (x, d = 1) => (x == null || !isFinite(x) ? "n/a" : (x * 100).toFixed(d) + "%"),
    num: (x, d = 1) => (x == null || !isFinite(x) ? "n/a" : (+x).toFixed(d)),
    seconds: (x) => (x == null || !isFinite(x) ? "n/a" : (+x).toFixed(1) + " s"),

    async api(path, opts) {
      let r;
      try { r = await fetch(path, opts); } catch (e) { throw new Error("Cannot reach the VeriCall server. Is it still running?"); }
      let body = null;
      const text = await r.text();
      try { body = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
      if (!r.ok) {
        const d = body && body.detail;
        const msg = typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x.msg).join("; ") : `Request failed (${r.status})`;
        const err = new Error(msg); err.status = r.status; throw err;
      }
      return body;
    },
    async get(path) {  // cached GET for the immutable result files
      if (!VC._cache[path]) VC._cache[path] = VC.api(path).catch((e) => { delete VC._cache[path]; throw e; });
      return VC._cache[path];
    },
    toast(msg) {
      if (VC.alerts) { VC.alerts.notify({ code: "toast-" + msg, level: "warn", title: msg, ttl: 5000, cooldown: 1500 }); return; }
      const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "alert"); t.textContent = msg;
      document.body.appendChild(t); setTimeout(() => t.remove(), 4500);
    },
    errorBox(e) { return `<div class="err-box" role="alert"><b>Something went wrong.</b><br>${esc(e && e.message ? e.message : e)}</div>`; },
    register(name, page) { VC.pages[name] = page; },

    async route() {
      const name = (location.hash.replace(/^#\/?/, "").split("?")[0] || "overview");
      const key = VC.pages[name] ? name : "overview";
      const view = document.getElementById("view");
      if (VC._cur && VC._cur.destroy) { try { VC._cur.destroy(); } catch (e) { console.error(e); } }
      VC._cur = null;
      document.querySelectorAll(".nav a.item").forEach((a) => {
        const on = a.dataset.route === key; a.classList.toggle("active", on);
        if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      });
      const page = VC.pages[key];
      document.title = `${page.title} - VeriCall Studio`;
      view.innerHTML = '<div class="skeleton"></div>';
      const token = (VC._token = (VC._token || 0) + 1);
      try {
        VC._cur = page;
        await page.render(view, token);
      } catch (e) {
        console.error(e);
        if (token === VC._token) view.innerHTML = VC.errorBox(e);
      }
      window.scrollTo(0, 0);
    },
    stale: (token) => token !== VC._token,

    async refreshChip() {
      const chip = document.getElementById("live-chip");
      try {
        const st = await VC.api("/api/live/status");
        VC.liveStatus = st;
        chip.innerHTML = `<span class="dot ${st.available ? "ok" : "off"}"></span><span>${st.available ? "Live engine ready" : "Live engine: weights needed"}</span>`;
      } catch (e) {
        chip.innerHTML = '<span class="dot err"></span><span>Server unreachable</span>';
      }
    },

    start() {
      window.addEventListener("hashchange", () => VC.route());
      const tip = document.getElementById("tip");
      const show = (e) => {
        const t = e.target.closest && e.target.closest("[data-tip]");
        if (!t) { tip.hidden = true; return; }
        tip.textContent = t.getAttribute("data-tip"); tip.hidden = false;
        const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8), y = Math.max(8, e.clientY - tip.offsetHeight - 10);
        tip.style.left = x + "px"; tip.style.top = y + "px";
      };
      document.addEventListener("pointermove", show); document.addEventListener("click", show);
      document.addEventListener("scroll", () => { tip.hidden = true; }, { passive: true });
      VC.refreshChip(); VC.route();
      if (VC.alerts) VC.alerts.startHeartbeat();
    },
  };
  window.VC = VC;
})();
