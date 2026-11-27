/* Monitor: replays the stored per-frame logits of the trained models through the frozen alarm rule, in real time. */
(function () {
  const esc = VC.esc;
  const POL = { cusum: "CUSUM (paper's rule)", window2s: "2-second mean", frame: "Single frame" };
  let S = null, raf = 0, listSeq = 0, loadSeq = 0, evalSeq = 0;

  function stop() { cancelAnimationFrame(raf); raf = 0; if (S) S.playing = false; }

  VC.register("monitor", {
    title: "Monitor",
    destroy() { stop(); S = null; },
    async render(el, token) {
      const rb = await VC.get("/api/robustness");
      if (VC.stale(token)) return;
      S = { cfg: "mbv3-vc", cond: "orig", policy: "cusum", speed: 1, blind: true, trace: null, idx: -1, t: 0, playing: false, finished: false, videos: [], vid: null };
      const cfgOpts = Object.entries(rb.configs).map(([k, c]) => `<option value="${k}">${esc(c.backbone)} · ${esc(c.aug_label)}</option>`).join("");
      const condOpts = rb.conditions.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join("");
      el.innerHTML = `
        <div class="mobilebar"><span>VeriCall Studio</span></div>
        <div class="page-head"><h1>Call monitor</h1>
          <p>Pick a test video and press play. The app feeds the <b>real per-frame outputs of the trained network</b> (saved from the Colab run) through the alarm rule at call speed, exactly as a live call would.
          The thresholds are frozen – tuned once on clean genuine validation video and never adapted to the channel.</p></div>
        <div class="card"><div class="row" style="align-items:flex-end">
          <label class="f">Model<select id="m-cfg">${cfgOpts}</select></label>
          <label class="f">Channel the video went through<select id="m-cond">${condOpts}</select></label>
          <label class="f">Decision rule<select id="m-pol">${Object.entries(POL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
          <label class="f" style="min-width:220px">Test video<select id="m-vid" aria-label="Test video"></select></label>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn primary" id="m-play">▶ Play</button>
          <button class="btn" id="m-restart">↺ Restart</button>
          <button class="btn" id="m-rand">🎲 Random video</button>
          <span class="seg" id="m-speed" role="group" aria-label="Playback speed"><button data-s="1" class="on">1×</button><button data-s="2">2×</button><button data-s="4">4×</button></span>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="m-blind" checked> <span class="muted">Blind mode (hide ground truth until the end)</span></label>
        </div></div>
        <div id="m-body" style="margin-top:16px"></div>`;
      const g = (id) => el.querySelector(id);
      g("#m-cfg").value = S.cfg;
      g("#m-cfg").onchange = (e) => { S.cfg = e.target.value; loadList(true); };
      g("#m-cond").onchange = (e) => { S.cond = e.target.value; loadList(true); };
      g("#m-pol").onchange = (e) => { S.policy = e.target.value; draw(); refreshEval(); };
      g("#m-vid").onchange = (e) => loadVideo(e.target.value);
      g("#m-play").onclick = togglePlay;
      g("#m-restart").onclick = () => { restart(); play(); };
      g("#m-rand").onclick = randomVideo;
      g("#m-blind").onchange = (e) => { S.blind = e.target.checked; fillList(); draw(); };
      g("#m-speed").onclick = (e) => {
        const b = e.target.closest("button"); if (!b) return;
        const wasPlaying = S.playing; if (wasPlaying) stop();
        S.speed = +b.dataset.s; g("#m-speed").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
        if (wasPlaying) play();
      };
      el.querySelector("#m-body").innerHTML = `
        <div id="m-verdict"></div>
        <div class="grid g-main" style="margin-top:16px">
          <div class="grid" style="gap:16px">
            <div class="card"><h3>Network output per frame <small class="muted">logit z (higher = more likely synthetic)</small></h3><div id="m-ch1"></div><div id="m-lg1"></div></div>
            <div class="card"><h3>CUSUM evidence <small class="muted">alarm when S reaches h</small></h3><div id="m-ch2"></div></div>
          </div>
          <div class="grid" style="gap:16px;align-content:start">
            <div class="card"><h3>Current frame</h3><div id="m-now"></div></div>
            <div class="card"><h3>Whole test set on this channel <span class="pill" id="m-evpill"></span></h3><div id="m-eval"></div></div>
            <div class="card"><h3>Frozen parameters</h3><div id="m-par"></div></div>
          </div>
        </div>`;
      await loadList(true);
    },
  });

  async function loadList(pickFirst) {
    stop();
    const seq = ++listSeq;
    const body = document.getElementById("m-body"); if (!body) return;
    try {
      const r = await VC.api(`/api/replay/videos?cfg=${S.cfg}&cond=${S.cond}&limit=1000`);
      if (seq !== listSeq || !S) return;
      S.videos = r.videos;
      fillList();
      if (!r.videos.length) throw new Error("No videos for this selection");
      const keep = S.vid && r.videos.find((v) => v.id === S.vid);
      await loadVideo(keep ? S.vid : r.videos[Math.floor(Math.random() * r.videos.length)].id);
      refreshEval();
    } catch (e) { if (seq === listSeq) document.getElementById("m-verdict").innerHTML = VC.errorBox(e); }
  }

  function fillList() {
    const sel = document.getElementById("m-vid"); if (!sel || !S) return;
    sel.innerHTML = S.videos.map((v) => `<option value="${esc(v.id)}">${esc(v.id)}${S.blind ? "" : v.label ? " · manipulated" : " · genuine"}</option>`).join("");
    if (S.vid) sel.value = S.vid;
  }

  function randomVideo() {
    if (!S || !S.videos.length) return;
    const v = S.videos[Math.floor(Math.random() * S.videos.length)];
    document.getElementById("m-vid").value = v.id;
    loadVideo(v.id).then(play);
  }

  async function loadVideo(id) {
    stop();
    const seq = ++loadSeq;
    try {
      const tr = await VC.api(`/api/replay/trace?cfg=${S.cfg}&cond=${S.cond}&vid=${encodeURIComponent(id)}`);
      if (seq !== loadSeq || !S) return;
      S.vid = id; S.trace = tr; restart(); draw();
      const sel = document.getElementById("m-vid"); if (sel) sel.value = id;
    } catch (e) { VC.toast(e.message); }
  }

  function restart() { stop(); S.idx = -1; S.t = 0; S.finished = false; const b = document.getElementById("m-play"); if (b) b.textContent = "▶ Play"; draw(); }
  function togglePlay() { if (!S.trace) return; if (S.playing) { stop(); document.getElementById("m-play").textContent = "▶ Resume"; } else { if (S.finished) restart(); play(); } }
  function play() {
    if (!S || !S.trace) return;
    S.playing = true; document.getElementById("m-play").textContent = "❚❚ Pause";
    const start = performance.now() - (S.t / S.speed) * 1000;
    const tick = (now) => {
      if (!S || !S.playing) return;
      S.t = ((now - start) / 1000) * S.speed;
      const T = S.trace.t; let i = S.idx; while (i + 1 < T.length && T[i + 1] <= S.t) i++;
      if (i !== S.idx) { S.idx = i; draw(); }
      if (S.t >= S.trace.duration + 0.3) { S.finished = true; S.playing = false; S.idx = T.length - 1; document.getElementById("m-play").textContent = "▶ Replay"; draw(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  async function refreshEval() {
    const seq = ++evalSeq, box = document.getElementById("m-eval"); if (!box) return;
    box.innerHTML = '<div class="skeleton" style="height:120px"></div>';
    try {
      const r = await VC.api(`/api/replay/evaluate?cfg=${S.cfg}&cond=${S.cond}&policy=${S.policy}`);
      if (seq !== evalSeq || !document.getElementById("m-eval")) return;
      document.getElementById("m-evpill").textContent = `${r.n_fake + r.n_real} videos`;
      box.innerHTML = `
        <div class="grid g2" style="gap:10px"><div class="kpi"><div class="l">Fakes flagged</div><div class="v good mono" style="font-size:1.5rem">${VC.pct(r.det_rate)}</div></div>
        <div class="kpi"><div class="l">Genuine falsely flagged</div><div class="v ${r.far > 0.06 ? "bad" : "acc"} mono" style="font-size:1.5rem">${VC.pct(r.far)}</div></div></div>
        <div class="cm" style="margin:12px 0"><div class="h"></div><div class="h">Alarm</div><div class="h">No alarm</div>
          <div class="h">Fake</div><div class="tp">${r.tp}</div><div class="fn">${r.fn}</div>
          <div class="h">Genuine</div><div class="fp">${r.fp}</div><div class="tn">${r.tn}</div></div>
        <p class="muted" style="margin:0;font-size:.82rem">Median time to alarm (flagged fakes): <b class="mono">${VC.seconds(r.median_t)}</b> · 90th pct <b class="mono">${VC.seconds(r.p90_t)}</b>.
        Computed live on the server from the stored scores (seed 0).</p>`;
    } catch (e) { if (seq === evalSeq) box.innerHTML = VC.errorBox(e); }
  }

  function draw() {
    if (!S || !S.trace || !document.getElementById("m-verdict")) return;
    const tr = S.trace, par = tr.params, n = tr.t.length, i = S.idx, tNow = S.t;
    const upto = i + 1;
    const alarmT = tr.alarm_t[S.policy];
    const alarmed = alarmT != null && i >= 0 && tr.t[i] >= alarmT;
    const pts = (arr) => tr.t.slice(0, upto).map((t, k) => [t, arr[k]]);

    // verdict banner
    let cls = "idle", title = "Ready – press Play", sub = `${tr.duration.toFixed(1)} s clip · ${n} analysed frames at ~4 fps`, icon = "▶";
    if (i >= 0) {
      cls = alarmed ? "alert" : "ok"; icon = alarmed ? "⚠" : "✓";
      title = alarmed ? `ALERT – likely synthetic face (since ${alarmT.toFixed(1)} s)` : "No alert";
      sub = `Rule: ${POL[S.policy]} · t = ${Math.min(tNow, tr.duration).toFixed(1)} s of ${tr.duration.toFixed(1)} s`;
    }
    let truth = "";
    if (S.finished || !S.blind) {
      const fake = tr.label === 1, hit = alarmT != null;
      const outcome = fake ? (hit ? ["good", "Correct: manipulated video flagged", `first alarm at ${alarmT.toFixed(1)} s`] : ["bad", "Missed: manipulated video not flagged", "false negative"])
                           : (hit ? ["bad", "False alarm on a genuine video", `alarm at ${alarmT.toFixed(1)} s`] : ["good", "Correct: genuine video not flagged", "true negative"]);
      truth = S.finished
        ? `<span class="pill ${outcome[0]}">${esc(outcome[1])} · ${esc(outcome[2])}</span>`
        : `<span class="pill">Ground truth: ${fake ? "manipulated" : "genuine"}${fake ? ` (${esc(tr.method)})` : ""}</span>`;
    }
    document.getElementById("m-verdict").innerHTML = `<div class="verdict ${cls}" role="status" aria-live="polite"><div class="ico" aria-hidden="true">${icon}</div>
      <div class="sp"><div class="big">${esc(title)}</div><div class="muted">${esc(sub)}</div></div>${truth}</div>`;

    // chart 1: logits
    const zmin = Math.min(-2, ...tr.z) - 1, zmax = Math.max(2, ...tr.z) + 1;
    const hl = [], series = [];
    series.push({ name: "frame logit z", color: "#4cc9f0", pts: pts(tr.z), dots: true, r: 3, tip: (p) => `t=${p[0].toFixed(2)} s · z=${p[1].toFixed(2)} · p(fake)=${(100 / (1 + Math.exp(-p[1]))).toFixed(1)}%` });
    series.push({ name: "2-s mean", color: "#ffb84d", pts: pts(tr.win_mean), width: 1.6, dash: "4 3" });
    if (S.policy === "frame") hl.push({ y: par.frame.tau, label: `τ = ${par.frame.tau.toFixed(2)}`, color: "#ff5d73" });
    if (S.policy === "window2s") hl.push({ y: par.window2s.tau, label: `τ = ${par.window2s.tau.toFixed(2)} (2-s mean)`, color: "#ff5d73" });
    hl.push({ y: 0, label: "", color: "#3a4c7d", dash: "2 4" });
    const vl = alarmed ? [{ x: alarmT, label: "alarm", color: "#ff5d73" }] : [];
    document.getElementById("m-ch1").innerHTML = Charts.line({ h: 250, series, hlines: hl, vlines: vl, x: { min: 0, max: Math.ceil(tr.duration), fmt: (v) => v + "s" }, y: { min: zmin, max: zmax, fmt: (v) => v.toFixed(0) }, yLabel: "logit z", aria: "Per-frame logits over time" });
    document.getElementById("m-lg1").innerHTML = Charts.legend([{ name: "frame logit", color: "#4cc9f0" }, { name: "2-second mean", color: "#ffb84d" }]);

    // chart 2: cusum
    const smax = Math.max(par.cusum.h * 1.25, ...tr.cusum);
    document.getElementById("m-ch2").innerHTML = Charts.line({ h: 200, series: [{ name: "S", color: "#7c9cff", pts: pts(tr.cusum), width: 2.4, fill: true }],
      hlines: [{ y: par.cusum.h, label: `h = ${par.cusum.h.toFixed(2)}`, color: "#ff5d73" }], vlines: S.policy === "cusum" ? vl : [],
      x: { min: 0, max: Math.ceil(tr.duration), fmt: (v) => v + "s" }, y: { min: 0, max: smax, fmt: (v) => v.toFixed(0) }, yLabel: "S", aria: "CUSUM statistic over time" });

    // current frame panel
    const p = i >= 0 ? tr.p[i] : null;
    const faces = tr.face.reduce((a, b) => a + b, 0);
    const cells = tr.t.map((_, k) => { const on = k <= i; const pp = tr.p[k]; const col = on ? `hsl(${Math.round(150 - 150 * pp)} 70% ${35 + 10 * pp}%)` : ""; return `<i style="${on ? `background:${col};border-color:${col}` : ""}" data-tip="${on ? `t=${tr.t[k].toFixed(2)} s · p(fake)=${(pp * 100).toFixed(1)}%` : "not yet received"}"></i>`; }).join("");
    document.getElementById("m-now").innerHTML = `
      <div class="row" style="justify-content:space-between"><span class="muted">p(fake) for this frame</span><b class="mono">${p == null ? "–" : (p * 100).toFixed(1) + "%"}</b></div>
      <div class="meter" style="margin:6px 0 12px"><i style="width:${p == null ? 0 : (p * 100).toFixed(1)}%"></i></div>
      <dl class="kv"><dt>Frame</dt><dd class="mono">${Math.max(0, upto)} / ${n}</dd><dt>logit z</dt><dd class="mono">${i >= 0 ? tr.z[i].toFixed(2) : "–"}</dd>
        <dt>CUSUM S</dt><dd class="mono">${i >= 0 ? tr.cusum[i].toFixed(2) : "–"} / ${par.cusum.h.toFixed(2)}</dd><dt>Face found</dt><dd class="mono">${faces} / ${n} frames</dd></dl>
      <div class="cells" style="margin-top:12px" aria-hidden="true">${cells}</div>
      <p class="muted" style="margin:10px 0 0;font-size:.78rem">Each cell is one analysed frame, green = looks genuine, red = looks synthetic.</p>`;
    document.getElementById("m-par").innerHTML = `<dl class="kv"><dt>Run</dt><dd class="mono">${esc(tr.run)}</dd><dt>Single-frame τ</dt><dd class="mono">${par.frame.tau.toFixed(2)}</dd>
      <dt>2-s mean τ</dt><dd class="mono">${par.window2s.tau.toFixed(2)}</dd><dt>CUSUM k / h</dt><dd class="mono">${par.cusum.k.toFixed(2)} / ${par.cusum.h.toFixed(2)}</dd></dl>
      <p class="muted" style="margin:8px 0 0;font-size:.78rem">k = midpoint of mean genuine / fake validation logits; h = 95th percentile of max S over genuine validation videos.</p>`;
  }
})();
