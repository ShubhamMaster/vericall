VC.register("overview", {
  title: "Overview",
  async render(el, token) {
    const [meta, rb, lat] = await Promise.all([VC.get("/api/meta"), VC.get("/api/robustness"), VC.get("/api/latency")]);
    if (VC.stale(token)) return;
    const R = rb.robust, esc = VC.esc, P = VC.pct;
    const cfgs = Object.keys(R);
    const auc = (c, k) => R[c][k].auc.mean;
    const origs = cfgs.map((c) => auc(c, "orig") * 100);
    const codec = ["h264_360p_1000k", "h264_360p_400k", "vp8_360p_400k", "h264_360p_400k_15fps"];
    const maxDrop = Math.max(...cfgs.flatMap((c) => codec.map((k) => (auc(c, "orig") - auc(c, k)) * 100)));
    const dk = "lowlight_h264_360p_400k", hc = "h264_180p_150k";
    const gDark = rb.gains["mbv3|" + dk], gHc = rb.gains["mbv3|" + hc];
    const det = (c, k) => R[c][k].policies.cusum.det_rate.mean;
    const far = Math.max(...cfgs.flatMap((c) => rb.conditions.map((cd) => R[c][cd.key].policies.cusum.far.mean)));
    const ms2 = lat.local_cpu.models.mobilenet_v3_large.cpu_2t.median_ms;
    const ds = meta.dataset;
    el.innerHTML = `
      <div class="mobilebar"><span>VeriCall Studio</span></div>
      <section class="hero">
        <span class="pill">Final-year project · trained models + research paper</span>
        <h1 style="margin-top:12px">Is the person on your video call real?</h1>
        <p class="muted" style="max-width:70ch;font-size:1.02rem">VeriCall watches the <em>received</em> video of a call, scores the face four times per second with a compact CNN and raises an alarm
        through a pre-tuned CUSUM rule. This studio lets you replay the real model outputs, see how call compression and low light affect them, and run the detector live.</p>
        <div class="row" style="margin-top:14px">
          <a class="btn primary" href="#/monitor">▶ Open the monitor</a>
          <a class="btn" href="#/robustness">Robustness results</a>
        </div>
      </section>

      <div class="grid g4" style="margin-top:18px">
        <div class="card kpi"><div class="l">AUC at original quality</div><div class="v good mono">${Math.min(...origs).toFixed(2)}–${Math.max(...origs).toFixed(2)}%</div>
          <div class="s muted">in-dataset upper bound (Celeb-DF v2 test list)</div></div>
        <div class="card kpi"><div class="l">Cost of 360p call codecs</div><div class="v acc mono">≤ ${maxDrop.toFixed(2)} pt</div>
          <div class="s muted">H.264 / VP8, 400 kb/s–1 Mb/s, 15 fps</div></div>
        <div class="card kpi"><div class="l">Dark + noise stream, MobileNetV3</div><div class="v warn mono">${P(auc("mbv3-std", dk))} → ${P(auc("mbv3-vc", dk))}</div>
          <div class="s muted">call-channel augmentation: +${(gDark.mean_diff * 100).toFixed(1)} pt AUC (p = ${gDark.welch_p.toFixed(3)})</div></div>
        <div class="card kpi"><div class="l">Classifier time per face</div><div class="v mono">${ms2.toFixed(0)} ms</div>
          <div class="s muted">MobileNetV3-Large, 2 laptop CPU threads (budget: 250 ms at 4 fps)</div></div>
      </div>

      <div class="grid g-main" style="margin-top:16px">
        <div class="card">
          <h3>How the pipeline works</h3>
          <div class="steps" style="margin-top:8px">
            <div><b>1 · Receive</b>Decoded video of the other participant. No audio, no sender cooperation.</div>
            <div><b>2 · Sample</b>4 frames per second; the largest face is located (YuNet).</div>
            <div><b>3 · Crop</b>Square crop 1.3× the face, resized to 224 × 224.</div>
            <div><b>4 · Score</b>EfficientNet-B0 or MobileNetV3-Large → one logit per frame.</div>
            <div><b>5 · Decide</b>CUSUM with parameters frozen on genuine validation videos (${(meta.alpha * 100).toFixed(0)}% false-alarm target).</div>
          </div>
          <p class="muted" style="margin-top:14px">Four configurations were trained – two backbones × standard / call-channel augmentation – each with three seeds on
          ${ds.counts["train/real"] + ds.counts["train/celebdf-synth"]} Celeb-DF v2 training videos, and evaluated on ${ds.counts["test/real"] + ds.counts["test/celebdf-synth"]} test videos,
          plus ${ds.robust_subset} of them re-encoded through six simulated call channels.</p>
        </div>
        <div class="card">
          <h3>What the results say</h3>
          <ul class="clean">
            <li>Ranking quality (AUC) barely changes under common 360p call codecs.</li>
            <li>A 180p stream or a dark, noisy stream hurts far more – and the augmentation helps there (+${(gHc.mean_diff * 100).toFixed(1)} / +${(gDark.mean_diff * 100).toFixed(1)} pt for MobileNetV3).</li>
            <li><b>Decisions degrade more than AUC:</b> with thresholds frozen on clean video the CUSUM alarm flags ${P(det("mbv3-vc", "orig"), 0)} of fakes at original quality but only ${P(det("mbv3-vc", dk), 0)} on the dark stream (false alarms ≤ ${P(far)}).</li>
          </ul>
          <div class="note" style="margin-top:10px">Study is in-dataset (Celeb-DF v2 only) and channels are simulated. Near-100% AUC is an upper bound, not a promise for real calls.</div>
        </div>
      </div>

      <div class="grid g3" style="margin-top:16px">
        <a href="#/monitor" class="card" style="text-decoration:none;color:inherit"><h3>Monitor →</h3><p class="muted" style="margin:0">Replay ${meta.n_replay_videos.toLocaleString()} real per-frame model outputs through the alarm rule and watch the CUSUM climb.</p></a>
        <a href="#/robustness" class="card" style="text-decoration:none;color:inherit"><h3>Robustness →</h3><p class="muted" style="margin:0">Standard vs call-channel training across seven channels, with seed spread and significance.</p></a>
        <a href="#/live" class="card" style="text-decoration:none;color:inherit"><h3>Live →</h3><p class="muted" style="margin:0">Webcam, video or image analysis with the trained weights (${(VC.liveStatus && VC.liveStatus.available) ? "engine ready" : "copy the weights to enable"}).</p></a>
      </div>`;
  },
});
