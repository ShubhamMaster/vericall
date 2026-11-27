VC.register("about", {
  title: "Paper",
  async render(el, token) {
    const [meta, runs] = await Promise.all([VC.get("/api/meta"), VC.get("/api/runs")]);
    if (VC.stale(token)) return;
    const esc = VC.esc, c = meta.dataset.counts;
    const rows = Object.values(runs).map((r) => `<tr><td>${esc(r.run)}</td><td class="mono">${(r.n_params / 1e6).toFixed(2)} M</td><td class="mono">${r.best_epoch + 1}/${r.epochs}</td>
      <td class="mono">${(r.val.auc * 100).toFixed(2)}</td><td class="mono">${(r.test_orig.auc * 100).toFixed(2)}</td><td class="mono">${(r.test_orig.acc * 100).toFixed(1)}</td><td class="mono">${r.train_minutes.toFixed(0)} min</td></tr>`).join("");
    el.innerHTML = `
      <div class="mobilebar"><span>VeriCall Studio</span></div>
      <div class="page-head"><h1>The research behind it</h1><p>${esc(meta.title)}</p></div>
      <div class="grid g2">
        <div class="card"><h3>Problem</h3><p>Live face-swap tools can drive a virtual webcam, so the face in a call is no longer proof of identity. Benchmark detectors are scored offline on clean clips, but a call delivers a shrunk, re-encoded, sometimes dim picture, and a deployed detector must decide within seconds using a threshold fixed in advance.</p>
          <h3 style="margin-top:14px">Approach</h3><ul class="clean"><li>Passive, receiver-side: only the received video is used.</li><li>4 fps sampling, YuNet face detection, compact CNN (EfficientNet-B0 / MobileNetV3-Large).</li>
          <li>CUSUM alarm with a ${(meta.alpha * 100).toFixed(0)}% false-alarm budget set on genuine validation videos, then frozen.</li><li>Evaluation through real-time H.264 / VP8 encodes (six channels), faces re-detected after encoding.</li><li>Training augmentation that imitates call degradations, compared with a standard one (3 seeds each).</li></ul></div>
        <div class="card"><h3>Data used</h3><dl class="kv"><dt>Dataset</dt><dd>${esc(meta.dataset.name)} (${meta.dataset.n.toLocaleString()} videos)</dd>
          <dt>Training</dt><dd class="mono">${c["train/real"]} genuine / ${c["train/celebdf-synth"].toLocaleString()} fake</dd><dt>Validation</dt><dd class="mono">${c["val/real"]} / ${c["val/celebdf-synth"]}</dd><dt>Test</dt><dd class="mono">${c["test/real"]} / ${c["test/celebdf-synth"]}</dd>
          <dt>Call-channel subset</dt><dd class="mono">${meta.dataset.robust_subset} videos</dd><dt>Face detector</dt><dd>${esc(meta.faces.detector)} (found in ${(meta.faces.detect_rate * 100).toFixed(2)}% of frames)</dd><dt>Code version</dt><dd class="mono">${esc(meta.code_version || "n/a")}</dd></dl>
          <div class="note info" style="margin-top:12px">${esc(meta.dataset.note.split(" (manifest")[0])}</div></div>
      </div>
      <div class="card" style="margin-top:16px"><h3>Limitations stated in the paper</h3><ul class="clean">
        <li><b>In-dataset only.</b> Training and test are both Celeb-DF v2; the test list shares identities and source footage with the training videos, so near-100% AUC at original quality is an upper bound.</li>
        <li><b>Simulated channels.</b> Codec, resolution, bit-rate and darkening were applied offline; real calls add packet loss, rate adaptation and virtual cameras.</li>
        <li><b>Single manipulation type and single face.</b> No audio, no multi-party grids, no live face-swap tools.</li>
        <li><b>Decisions are fragile on poor channels.</b> A detector tuned on clean video can fail silently on a dark or very low-resolution stream.</li>
        <li>A detector is a decision aid, not proof: a flag should trigger a second check (for example a call-back), never an accusation.</li></ul></div>
      <div class="card" style="margin-top:16px"><h3>All 12 trained runs</h3><div class="tablewrap"><table><thead><tr><th>Run</th><th>Params</th><th>Best epoch</th><th>Val AUC</th><th>Test AUC</th><th>Test acc (p=0.5)</th><th>Train time</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="muted" style="margin:8px 0 0;font-size:.82rem">Trained on a Colab T4 for ${runs[Object.keys(runs)[0]].epochs} epochs each. Values are read from the run reports; validation AUC is of the selected best epoch.</p></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h3>Paper figure – robustness</h3><img class="fig" src="/static/assets/fig_robust.png" alt="Figure from the paper: AUC under call channels" loading="lazy"></div>
        <div class="card"><h3>Paper figure – time to decision</h3><img class="fig" src="/static/assets/fig_time_channels.png" alt="Figure from the paper: AUC against observation time per channel" loading="lazy"></div></div>`;
  },
});
