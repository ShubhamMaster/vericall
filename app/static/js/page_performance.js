VC.register("performance", {
  title: "Speed",
  async render(el, token) {
    const lat = await VC.get("/api/latency");
    if (VC.stale(token)) return;
    const esc = VC.esc;
    const NAMES = { mobilenet_v3_small: "MobileNetV3-Small", mobilenet_v3_large: "MobileNetV3-Large", efficientnet_b0: "EfficientNet-B0", resnet18: "ResNet-18", resnet50: "ResNet-50" };
    const COL = ["#4cc9f0", "#7c9cff", "#3ddc97", "#ffb84d"];
    const st = { tag: "local_cpu" };
    const BUDGET = 250; // ms per analysed frame at 4 fps
    const pipe = lat.colab.pipeline;

    el.innerHTML = `
      <div class="mobilebar"><span>VeriCall Studio</span></div>
      <div class="page-head"><h1>Is it fast enough for a live call?</h1>
        <p>The detector analyses four frames per second, so each frame has a budget of ${BUDGET} ms. These are the measured latencies of the classifier (batch size 1, median of repeated runs) on your laptop CPU and on Colab.</p></div>
      <div class="row" style="margin-bottom:14px"><span class="seg" id="p-tag" role="group" aria-label="Hardware">
        <button data-v="local_cpu" class="on">Laptop CPU</button><button data-v="colab">Colab (2 CPU threads / T4 GPU)</button></span>
        <span class="muted" id="p-host"></span></div>
      <div class="card"><h3>Classifier time per face <small class="muted">median ms, lower is better</small></h3><div id="p-chart"></div><div id="p-lg"></div><p class="muted" id="p-budget" style="margin:8px 0 0;font-size:.82rem"></p></div>
      <div class="card" style="margin-top:16px"><h3>Model details</h3><div class="tablewrap" id="p-tab"></div></div>
      <div class="card" style="margin-top:16px"><h3>Full per-frame path <small class="muted">${esc(pipe.frame_size)} frame, ${pipe.cpu_threads} CPU threads (Colab VM), ${pipe.n_frames} frames</small></h3><div id="p-pipe"></div></div>`;

    function chart() {
      const d = lat[st.tag], models = Object.keys(NAMES).filter((m) => d.models[m]);
      const keys = st.tag === "local_cpu" ? [["cpu_1t", "1 thread"], ["cpu_2t", "2 threads"], ["cpu_4t", "4 threads"], ["cpu_12t", "12 threads"]] : [["cpu_2t", "CPU · 2 threads"], ["gpu_fp16", "T4 GPU · fp16"]];
      const groups = models.map((m) => ({ label: NAMES[m].replace("-", "-\n").replace("MobileNetV3-\n", "MobileNetV3\n"), bars: keys.map(([k, n], i) => {
        const r = d.models[m][k]; return { name: n, color: COL[i], value: r ? r.median_ms : null, tip: r ? `${NAMES[m]} · ${n}: ${r.median_ms.toFixed(1)} ms median (p95 ${r.p95_ms.toFixed(1)} ms)` : "n/a" };
      }) }));
      const max = Math.max(...groups.flatMap((g) => g.bars.map((b) => b.value || 0)));
      const top = Math.ceil((max * 1.1) / 10) * 10;
      document.getElementById("p-chart").innerHTML = Charts.bars({ h: 300, groups, y: { min: 0, max: top, fmt: (v) => v + " ms" }, hlines: BUDGET <= top ? [{ y: BUDGET, label: "250 ms budget", color: "#ff5d73" }] : [], aria: "Latency per model" });
      document.getElementById("p-budget").textContent = BUDGET <= top ? "" : `Every bar is far below the ${BUDGET} ms per-frame budget (slowest: ${max.toFixed(0)} ms).`;
      document.getElementById("p-lg").innerHTML = Charts.legend(keys.map(([, n], i) => ({ name: n, color: COL[i] })));
      document.getElementById("p-host").textContent = st.tag === "local_cpu" ? `${d.processor ? d.processor.split(" Family")[0] : ""} · ${d.cpu_count} logical CPUs · PyTorch ${d.torch}` : `${d.gpu} · ${d.cpu_count} vCPUs · PyTorch ${d.torch}`;
      const rows = models.map((m) => {
        const v = d.models[m], ref = st.tag === "local_cpu" ? v.cpu_2t : v.cpu_2t;
        const best = Math.min(...keys.map(([k]) => (v[k] ? v[k].median_ms : Infinity)));
        return `<tr><td>${NAMES[m]}${m === "mobilenet_v3_large" || m === "efficientnet_b0" ? ' <span class="pill good">used in VeriCall</span>' : ""}</td><td class="mono">${v.params_m.toFixed(2)} M</td><td class="mono">${v.gflops.toFixed(2)}</td>
          <td class="mono">${ref.median_ms.toFixed(1)} ms</td><td class="mono muted">${ref.p95_ms.toFixed(1)} ms</td><td class="mono">${best.toFixed(1)} ms</td></tr>`;
      });
      document.getElementById("p-tab").innerHTML = `<table><thead><tr><th>Model</th><th>Parameters</th><th>GFLOPs</th><th>2-thread median</th><th>2-thread p95</th><th>Best configuration</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
    }
    function pipeline() {
      const det = pipe.detect.median_ms, crop = pipe.crop.median_ms;
      const row = (name, full, p95) => {
        const cls = Math.max(0, full.median_ms - det - crop), tot = full.median_ms, w = (x) => ((x / BUDGET) * 100).toFixed(1);
        return `<div style="margin:12px 0"><div class="row" style="justify-content:space-between"><b>${name}</b><span class="mono">${tot.toFixed(1)} ms median · p95 ${p95.toFixed(1)} ms</span></div>
          <div class="meter" style="height:16px;background:var(--bg2)" role="img" aria-label="${name} uses ${(tot / BUDGET * 100).toFixed(0)} percent of the frame budget">
            <div style="display:flex;height:100%;width:${Math.min(100, tot / BUDGET * 100).toFixed(1)}%"><i style="width:${(det / tot * 100).toFixed(1)}%;background:#7c9cff" data-tip="Face detection ${det.toFixed(1)} ms"></i><i style="width:${Math.max(0.5, crop / tot * 100).toFixed(1)}%;background:#ffb84d" data-tip="Crop ${crop.toFixed(2)} ms"></i><i style="flex:1;background:#4cc9f0" data-tip="Classifier ≈ ${cls.toFixed(1)} ms"></i></div></div>
          <small class="muted">uses ${(tot / BUDGET * 100).toFixed(0)}% of the ${BUDGET} ms budget at the median; ${p95 > BUDGET ? '<span class="bad">the 95th percentile exceeds the budget</span>' : "95th percentile within budget"}</small></div>`;
      };
      document.getElementById("p-pipe").innerHTML = row("MobileNetV3-Large", pipe.full_mobilenet_v3_large, pipe.full_mobilenet_v3_large.p95_ms) + row("EfficientNet-B0", pipe.full_efficientnet_b0, pipe.full_efficientnet_b0.p95_ms) +
        Charts.legend([{ name: "Face detection (YuNet)", color: "#7c9cff" }, { name: "Crop", color: "#ffb84d" }, { name: "Classifier (rest of the path)", color: "#4cc9f0" }]) +
        `<p class="muted" style="margin:10px 0 0;font-size:.82rem">Classifier share = full path − detection median − crop median (an approximation, not a separate measurement). Face-found rate in this test: ${(pipe.face_found_rate * 100).toFixed(0)}%.</p>`;
    }
    document.getElementById("p-tag").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.tag = b.dataset.v; document.querySelectorAll("#p-tag button").forEach((x) => x.classList.toggle("on", x === b)); chart(); });
    chart(); pipeline();
  },
});
