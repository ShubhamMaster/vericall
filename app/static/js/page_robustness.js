VC.register("robustness", {
  title: "Robustness",
  async render(el, token) {
    const rb = await VC.get("/api/robustness");
    if (VC.stale(token)) return;
    const esc = VC.esc, P = VC.pct;
    const STD = "#9aa7d0", VCc = "#4cc9f0";
    const CH = ["#4cc9f0", "#7c9cff", "#3ddc97", "#ffb84d", "#c792ea", "#ff8f6b", "#ff5d73"];
    const st = { bb: "mbv3", pol: "cusum", tcfg: "mbv3-vc" };
    const BB = { effb0: "EfficientNet-B0", mbv3: "MobileNetV3-Large" };
    const POL = { cusum: "CUSUM", window2s: "2-s mean", frame: "Single frame" };
    const conds = rb.conditions;

    el.innerHTML = `
      <div class="mobilebar"><span>VeriCall Studio</span></div>
      <div class="page-head"><h1>Robustness under call-channel degradations</h1>
        <p>The test videos were passed through simulated video-call channels (low-latency H.264 and VP8 encodes, a 180p stream, and a dark + noisy stream) before faces were re-detected and scored.
        Each bar is the mean of <b>three training seeds</b>; whiskers show ±1 sample standard deviation and dots are the individual seeds.</p></div>
      <div class="row" style="margin-bottom:14px"><span class="muted">Backbone</span><span class="seg" id="r-bb" role="group" aria-label="Backbone">
        <button data-v="mbv3" class="on">MobileNetV3-Large</button><button data-v="effb0">EfficientNet-B0</button></span></div>
      <div class="card"><h3>AUC per channel <small class="muted">y-axis starts at 80%</small></h3><div id="r-auc"></div>
        <div class="legend"><span><i style="background:${STD}"></i>Standard augmentation</span><span><i style="background:${VCc}"></i>Call-channel augmentation</span></div></div>
      <div class="card" style="margin-top:16px"><h3>Does the call-channel augmentation help?</h3><div class="tablewrap" id="r-gain"></div>
        <p class="muted" style="margin:10px 0 0;font-size:.82rem">Δ = difference of the 3-seed mean AUCs (augmented − standard). <b>p</b> = Welch t-test over the 3 seed AUCs (low power: 3 vs 3). The video-level interval is a bootstrap over test videos for seed 0 only and ignores seed variation.</p></div>
      <div class="card" style="margin-top:16px"><div class="row"><h3 style="margin:0">Decisions with frozen thresholds</h3><span class="sp"></span>
        <span class="seg" id="r-pol" role="group" aria-label="Decision rule"><button data-v="cusum" class="on">CUSUM</button><button data-v="window2s">2-s mean</button><button data-v="frame">Single frame</button></span></div>
        <p class="muted" style="margin:6px 0 10px">Share of manipulated videos that raise an alarm. Parameters come from clean validation video and are <b>not</b> re-tuned for the channel – as in a real deployment.</p>
        <div id="r-det"></div><div class="tablewrap" id="r-dettab" style="margin-top:8px"></div></div>
      <div class="card" style="margin-top:16px"><div class="row"><h3 style="margin:0">How long must the detector watch?</h3><span class="sp"></span>
        <label class="f" style="max-width:300px;min-width:200px">Configuration<select id="r-tcfg">${Object.entries(rb.configs).map(([k, c]) => `<option value="${k}" ${k === st.tcfg ? "selected" : ""}>${esc(c.backbone)} · ${esc(c.aug_label)}</option>`).join("")}</select></label></div>
        <p class="muted" style="margin:6px 0 10px">Video-level AUC when only the first <i>t</i> seconds are analysed (mean over seeds).</p><div id="r-time"></div><div id="r-time-lg"></div></div>
      <div class="note" style="margin-top:16px"><b>Reading these numbers.</b> Original-quality results use all ${conds.length ? rb.robust["mbv3-vc"].orig.policies.cusum.n_fake + rb.robust["mbv3-vc"].orig.policies.cusum.n_real : ""} test videos and the channel results the
        ${rb.robust["mbv3-vc"].h264_180p_150k.policies.cusum.n_fake + rb.robust["mbv3-vc"].h264_180p_150k.policies.cusum.n_real}-video call-channel subset. Test and training videos share identities and source footage, so the clean-video AUC is an upper bound. Channels are simulated, not captured calls.</div>`;

    function aucBars() {
      const groups = conds.map((c) => ({
        label: c.short.replace(/ (?=\d|1M|15|180|360)/, "\n").replace("Dark + noise", "Dark +\nnoise"),
        bars: ["std", "vc"].map((a) => {
          const r = rb.robust[`${st.bb}-${a}`][c.key].auc;
          return { name: a, color: a === "std" ? STD : VCc, value: r.mean * 100, sd: r.std * 100, values: r.values.map((v) => v * 100),
                   tip: `${c.label}\n${a === "std" ? "Standard" : "Call-channel aug."}: ${(r.mean * 100).toFixed(2)}% ± ${(r.std * 100).toFixed(2)} (seeds: ${r.values.map((v) => (v * 100).toFixed(2)).join(", ")})` };
        }),
      }));
      document.getElementById("r-auc").innerHTML = Charts.bars({ h: 300, groups, y: { min: 80, max: 100, fmt: (v) => v + "%" }, aria: `AUC per channel for ${BB[st.bb]}` });
      document.getElementById("r-gain").innerHTML = `<table><thead><tr><th>Channel</th><th>Standard</th><th>Call-aug.</th><th>Δ (pt)</th><th>p (seeds)</th><th>95% CI (videos, seed 0)</th></tr></thead><tbody>${conds.map((c) => {
        const s = rb.robust[`${st.bb}-std`][c.key].auc, v = rb.robust[`${st.bb}-vc`][c.key].auc, g = rb.gains[`${st.bb}|${c.key}`];
        const d = g.mean_diff * 100, sig = g.welch_p < 0.05;
        const ci = g.video_ci_seed0 ? `[${(g.video_ci_seed0[0] * 100).toFixed(2)}, ${(g.video_ci_seed0[1] * 100).toFixed(2)}]` : "n/a";
        return `<tr><td>${esc(c.label)}</td><td class="mono">${(s.mean * 100).toFixed(2)}</td><td class="mono">${(v.mean * 100).toFixed(2)}</td>
          <td class="mono ${d > 0 ? (sig ? "good" : "") : "bad"}">${d > 0 ? "+" : ""}${d.toFixed(2)}</td><td class="mono ${sig ? "good" : "muted"}">${g.welch_p < 0.001 ? "<0.001" : g.welch_p.toFixed(3)}${sig ? " ✓" : ""}</td><td class="mono muted">${ci}</td></tr>`;
      }).join("")}</tbody></table>`;
    }

    function detBars() {
      const groups = conds.map((c) => ({
        label: c.short.replace(/ (?=\d|1M|15|180|360)/, "\n").replace("Dark + noise", "Dark +\nnoise"),
        bars: ["std", "vc"].map((a) => {
          const r = rb.robust[`${st.bb}-${a}`][c.key].policies[st.pol].det_rate;
          return { name: a, color: a === "std" ? STD : VCc, value: r.mean * 100, sd: r.std * 100, values: r.values.map((v) => v * 100),
                   tip: `${c.label}\n${a === "std" ? "Standard" : "Call-channel aug."}: ${(r.mean * 100).toFixed(1)}% of fakes flagged` };
        }),
      }));
      document.getElementById("r-det").innerHTML = Charts.bars({ h: 280, groups, y: { min: 0, max: 100, fmt: (v) => v + "%" }, aria: "Share of manipulated videos flagged" });
      document.getElementById("r-dettab").innerHTML = `<table><thead><tr><th>Channel</th><th>Flagged · std</th><th>Flagged · aug</th><th>False alarms · std</th><th>False alarms · aug</th><th>Median time to alarm (aug)</th></tr></thead><tbody>${conds.map((c) => {
        const s = rb.robust[`${st.bb}-std`][c.key].policies[st.pol], v = rb.robust[`${st.bb}-vc`][c.key].policies[st.pol];
        const warn = (x) => (x > 0.06 ? "bad" : "");
        return `<tr><td>${esc(c.label)}</td><td class="mono">${P(s.det_rate.mean)}</td><td class="mono">${P(v.det_rate.mean)}</td>
          <td class="mono ${warn(s.far.mean)}">${P(s.far.mean)}</td><td class="mono ${warn(v.far.mean)}">${P(v.far.mean)}</td><td class="mono">${VC.seconds(v.median_t.mean)}</td></tr>`;
      }).join("")}</tbody></table>`;
    }

    function timeLines() {
      const series = conds.map((c, i) => ({ name: c.short, color: CH[i % CH.length], width: 2, dots: true, r: 2.6,
        pts: rb.t_list.map((t) => [t, rb.robust[st.tcfg][c.key].auc_vs_t[String(t)].mean * 100]),
        tip: (p) => `${c.label}: ${p[1].toFixed(2)}% AUC after ${p[0]} s` }));
      document.getElementById("r-time").innerHTML = Charts.line({ h: 300, series, x: { min: 0, max: 12, ticks: [0, 2, 4, 6, 8, 10, 12], fmt: (v) => v + "s" }, y: { min: 70, max: 100, fmt: (v) => v + "%" }, xLabel: "observation time", yLabel: "AUC", aria: "AUC against observation time" });
      document.getElementById("r-time-lg").innerHTML = Charts.legend(conds.map((c, i) => ({ name: c.short, color: CH[i % CH.length] })));
    }

    const seg = (id, key, fn) => document.getElementById(id).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      st[key] = b.dataset.v; document.getElementById(id).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); fn();
    });
    seg("r-bb", "bb", () => { aucBars(); detBars(); });
    seg("r-pol", "pol", detBars);
    document.getElementById("r-tcfg").onchange = (e) => { st.tcfg = e.target.value; timeLines(); };
    aucBars(); detBars(); timeLines();
  },
});
