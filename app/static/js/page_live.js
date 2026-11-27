/* Live detection: webcam (WebSocket), uploaded video, single image. Needs the trained weights on the server. */
(function () {
  const esc = VC.esc;
  let L = null;

  function teardown() {
    if (!L) return;
    L.dead = true;
    try { if (L.ws) L.ws.close(); } catch (e) { /* ignore */ }
    if (L.stream) L.stream.getTracks().forEach((t) => t.stop());
    clearTimeout(L.timer);
    if (L.trk) L.trk.reset();
    if (L.unlog) L.unlog();
    VC.alerts.closeModal("deepfake-alarm");
    L = null;
  }

  const LIMITS = `<details class="limits card" style="margin-top:16px"><summary>What this detector can and cannot check</summary>
    <ul class="clean"><li><b>Can:</b> face-swap deepfakes similar to Celeb-DF in a clear video of one face, also after normal call compression.</li>
    <li><b>Cannot (your trained model):</b> a cloned <b>voice</b> (audio is not analysed), fully AI-generated or animated video, new face-swap tools (never tested), people other than the largest face, or a face it cannot find.</li>
    <li><b>Animation:</b> flat 2-D drawings and cartoons trigger a "Looks like animation" pop-up, because the face-swap score means nothing there. Shaded 3-D or photo-realistic AI video is not recognised.</li>
    <li><b>Second detector (experimental, off by default):</b> an open third-party "AI-generated image" model is built in, but it failed a local check – it called real photos "AI" after normal video compression – so it is switched off unless the server is started with <code>VERICALL_SECOND=1</code>.</li>
    <li><b>Weak:</b> dark or very low-resolution video – the detector can stay silent on a fake. The pop-up alerts warn you when the picture is in such a condition.</li>
    <li>An alarm is a reason for a second check, not proof.</li></ul></details>`;

  const TILES = [["Face", ["no_face"]], ["Lighting", ["dark", "dim", "overexposed"]], ["Sharpness", ["blurry"]], ["Face size", ["face_small", "face_cut"]], ["Faces in view", ["multi_face"]], ["Resolution", ["low_res"]], ["Content", ["animated"]]];
  const REL = { good: ["good", "Conditions good"], reduced: ["warn", "Reduced reliability"], poor: ["bad", "Poor – a fake may be missed"], unknown: ["", "Waiting for a face"] };
  function condHtml(m) {
    const q = m.quality || {}, codes = Object.fromEntries((m.issues || []).map((i) => [i.code, i.level]));
    const val = { Face: m.face ? "Found" : "Not found", Lighting: q.brightness == null ? "–" : `${q.brightness.toFixed(0)} / 255`, Sharpness: q.sharpness == null ? "–" : q.sharpness.toFixed(0),
      "Face size": q.face_px == null ? "–" : `${q.face_px.toFixed(0)} px`, "Faces in view": m.face ? String(q.n_faces || 1) : "0", Resolution: q.frame_w ? `${q.frame_w}×${q.frame_h}` : "–", Content: q.flat == null ? "–" : codes.animated ? "Animation?" : "Camera-like" };
    const rel = REL[m.reliability] || REL.unknown;
    return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">Call conditions</h3><span class="pill ${rel[0]}">${rel[1]}</span></div>
      <div class="cond-grid">${TILES.map(([k, cs]) => {
        const lv = cs.map((c) => codes[c]).filter(Boolean), cls = lv.includes("danger") ? "bad" : lv.length ? "warn" : (val[k] === "–" ? "na" : "ok");
        return `<div class="cond ${cls}"><div class="k">${k}</div><div class="v">${esc(val[k])}</div></div>`;
      }).join("")}</div>`;
  }
  const AI_STATE = { flag: ["bad", "Likely AI-generated"], clear: ["good", "No sign of AI generation"], soft: ["warn", "Not checked – picture too soft"], wait: ["", "Collecting frames…"] };
  function aiCard(ai, single) {
    const sec = (VC.liveStatus && VC.liveStatus.second) || {};
    const head = (pill) => `<div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 style="margin:0">AI-generated check <span class="muted" style="font-weight:500;font-size:.8rem">second detector</span></h3>${pill}</div>`;
    if (!sec.available) return `<div class="card">${head(`<span class="pill ${sec.installed ? "warn" : ""}">${sec.installed ? "switched off" : "not installed"}</span>`)}<p class="muted" style="margin:0">${esc(sec.message || "Second detector not installed.")} Your trained model alone cannot judge fully AI-generated or animated video.</p></div>`;
    if (!ai) return `<div class="card">${head('<span class="pill">waiting</span>')}<p class="muted" style="margin:0">Checks the whole picture once per second for signs of AI generation.</p></div>`;
    const st = AI_STATE[ai.state] || AI_STATE.wait, pct = ai.mean_p == null ? null : ai.mean_p * 100;
    const line = ai.state === "soft" ? `This detector mistakes blur for AI, so soft frames are skipped${ai.sharp != null ? ` (sharpness ${ai.sharp.toFixed(0)}, needs ${ai.min_sharp.toFixed(0)})` : ""}. Use a sharper, higher-quality picture.`
      : pct == null ? "No frame judged yet."
      : single ? `AI score ${pct.toFixed(0)}% for this image (alert level ${(ai.flag_at * 100).toFixed(0)}%). One image is weak evidence.`
      : `Mean AI score ${pct.toFixed(0)}% over ${ai.frames} sharp frame${ai.frames === 1 ? "" : "s"} (alert level ${(ai.flag_at * 100).toFixed(0)}%)${ai.skipped ? `; ${ai.skipped} soft frame${ai.skipped === 1 ? "" : "s"} skipped` : ""}.`;
    return `<div class="card">${head(`<span class="pill ${st[0]}">${st[1]}</span>`)}
      ${pct == null ? "" : `<div class="meter" style="margin-bottom:8px"><i style="width:${pct.toFixed(0)}%"></i></div>`}
      <p style="margin:0 0 6px">${line}</p><p class="muted" style="margin:0;font-size:.8rem"><b>Experimental.</b> Third-party model (${esc(sec.model || "local")}), not from the paper. It failed a local false-alarm check on compressed real photos, so treat it as a weak hint only.</p></div>`;
  }
  function aiDialog(ai, src) {
    VC.alerts.critical({ code: "ai-alarm", title: "This video looks AI-generated", body: "The second detector rates the picture as AI-generated. Your trained face-swap model cannot judge this kind of video, so this is the only signal.",
      facts: [["Detector", ((VC.liveStatus && VC.liveStatus.second) || {}).model || "second detector"], ["Mean AI score", `${(ai.mean_p * 100).toFixed(0)}% (alert level ${(ai.flag_at * 100).toFixed(0)}%)`], ["Frames judged", `${ai.frames}${ai.skipped ? ` (${ai.skipped} soft frames skipped)` : ""}`]],
      steps: ["Treat this as a weak hint: the detector is experimental and called compressed real photos AI in a local check.", "It can be wrong on soft, filtered, compressed or edited real video.", "Verify the person or the source of the video through another channel before trusting it."], source: src });
  }
  function issuesCard(list, rel, share) {
    const r = rel === "unknown" ? ["", "Cannot be judged"] : (REL[rel] || REL.unknown);
    if (!list.length) return `<div class="card"><h3>Capture conditions <span class="pill good">good</span></h3><p class="muted" style="margin:0">No lighting, sharpness, framing or resolution problem was found.</p></div>`;
    return `<div class="card"><h3>Capture conditions <span class="pill ${r[0]}">${r[1]}</span></h3>${list.map((i) => `<div class="issue ${i.level}"><b>${esc(i.title)}${share ? ` <span class="muted">· ${(i.share * 100).toFixed(0)}% of frames</span>` : ""}</b><div class="muted">${esc(i.detail)}</div><div>▸ ${esc(i.action)}</div></div>`).join("")}</div>`;
  }
  function popIssues(list, src) {
    list.slice(0, 3).forEach((i) => VC.alerts.notify({ code: "file-" + i.code, level: i.level, title: i.title, body: i.detail, action: i.action, ttl: 16000, cooldown: 0, source: src }));
  }

  VC.register("live", {
    title: "Live",
    destroy: teardown,
    async render(el, token) {
      teardown();
      const st = await VC.api("/api/live/status");
      VC.liveStatus = st; VC.refreshChip();
      if (VC.stale(token)) return;
      const head = `<div class="mobilebar"><span>VeriCall Studio</span></div><div class="page-head"><h1>Live detection</h1>
        <p>Run the trained detector on your webcam, an uploaded video or a single image. Frames are processed by the server on this machine and are not stored.</p></div>`;
      if (!st.available) { el.innerHTML = head + setupCard(st); wireSetup(el); return; }
      const usable = st.runs.filter((r) => r.usable);
      L = { run: (usable.find((r) => r.run === "mobilenet_v3_large__vc__s0") || usable[0]).run, ws: null, stream: null, hist: [], dead: false, running: false };
      el.innerHTML = head + `
        <div class="card"><div class="row" style="align-items:flex-end"><label class="f">Trained model<select id="l-run">${usable.map((r) => `<option value="${esc(r.run)}" ${r.run === L.run ? "selected" : ""}>${esc(r.run)}${r.trained ? "" : " (not from the paper)"}</option>`).join("")}</select></label>
          <span class="seg" id="l-tab" role="group" aria-label="Input"><button data-v="cam" class="on">Webcam</button><button data-v="video">Video file</button><button data-v="image">Image</button></span></div>
          <p class="muted" style="margin:10px 0 0;font-size:.82rem">Face detector: ${esc(st.detector)}${st.detector_note ? ` – ${esc(st.detector_note.replace(/\.$/, ""))}` : ""}. A live stream is judged in consecutive 12-second windows, the clip length the alarm was tuned for (≈5% false alarms per window on genuine validation video).</p></div>
        ${LIMITS}<div id="l-body" style="margin-top:16px"></div>`;
      el.querySelector("#l-run").onchange = (e) => { L.run = e.target.value; stopCam(); tab(L.tab || "cam"); };
      el.querySelector("#l-tab").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; el.querySelectorAll("#l-tab button").forEach((x) => x.classList.toggle("on", x === b)); tab(b.dataset.v); };
      tab("cam");
    },
  });

  function setupCard(st) {
    const rb = ["mobilenet_v3_large__vc__s0", "mobilenet_v3_large__std__s0", "efficientnet_b0__vc__s0", "efficientnet_b0__std__s0"];
    return `<div class="card"><h3>Trained weights needed <span class="pill warn">not installed</span></h3>
      <p>The results you provided contain every score, metric and latency measurement of the Colab run, but not the network weights (<code>.pt</code> files) – those were saved to Google Drive.
      The <b>Monitor</b> page already works with the real model outputs; for live inference:</p>
      <ol class="clean"><li>Open <code>MyDrive/VeriCall/weights/</code> on Google Drive and download e.g. ${rb.map((r) => `<code>${r}.pt</code>`).join(", ")}.</li>
        <li>Copy them into <code>${esc(st.weights_dir)}</code>.</li>
        <li><i>Optional:</i> add <code>face_detection_yunet_2023mar.onnx</code> (the detector used in the paper) to the same folder; otherwise OpenCV's Haar cascade is used.</li>
        <li>Press the button below – no restart is needed.</li></ol>
      <div class="row"><button class="btn primary" id="l-recheck">↻ Check again</button><a class="btn" href="#/monitor">Use the Monitor instead</a></div>
      <p class="muted" id="l-msg" style="margin:10px 0 0"></p>
      ${st.runs.length ? `<div class="note" style="margin-top:10px">Found files, but unusable: ${st.runs.map((r) => `${esc(r.file)} (${esc(r.reason || "?")})`).join(", ")}</div>` : ""}</div>`;
  }
  function wireSetup(el) {
    const b = el.querySelector("#l-recheck"); if (!b) return;
    b.onclick = async () => {
      b.disabled = true;
      try { const st = await VC.api("/api/live/status"); VC.refreshChip(); if (st.available) VC.route(); else el.querySelector("#l-msg").textContent = st.message; }
      catch (e) { VC.toast(e.message); } finally { b.disabled = false; }
    };
  }

  function tab(which) {
    stopCam(); L.tab = which;
    const body = document.getElementById("l-body");
    if (which === "cam") camUI(body); else if (which === "video") fileUI(body, "video"); else fileUI(body, "image");
  }

  // ------------------------------------------------------------------ webcam
  function camUI(body) {
    body.innerHTML = `
      <div id="l-verdict"></div>
      <div class="grid g-main" style="margin-top:16px">
        <div class="grid" style="gap:16px;align-content:start"><div class="card"><div class="stage"><video class="cam" id="l-video" playsinline muted></video><canvas class="ov" id="l-ov"></canvas></div>
          <div class="row" style="margin-top:12px"><button class="btn primary" id="l-start">Start camera</button><button class="btn" id="l-reset" disabled>Reset alarm</button><span class="muted" id="l-info"></span></div></div>
          <div class="card" id="l-cond"></div><div id="l-ai"></div></div>
        <div class="grid" style="gap:16px;align-content:start"><div class="card"><h3>p(fake) – last frames</h3><div id="l-c1"></div></div><div class="card"><h3>CUSUM evidence</h3><div id="l-c2"></div></div>
          <div class="card"><h3>Finished 12-s windows</h3><div id="l-win" class="muted">None yet.</div></div><div class="card" id="l-log"></div></div></div>`;
    verdict("idle");
    document.getElementById("l-cond").innerHTML = condHtml({ face: false, issues: [], quality: {}, reliability: "unknown" });
    document.getElementById("l-ai").innerHTML = aiCard(null);
    if (L.unlog) L.unlog();
    L.unlog = VC.alerts.mountLog(document.getElementById("l-log"));
    document.getElementById("l-start").onclick = () => (L.running ? stopCam() : startCam());
    document.getElementById("l-reset").onclick = () => { L.hist = []; L.lastAlarmT = null; L.aiFlag = false; document.getElementById("l-ai").innerHTML = aiCard(null); if (L.trk) L.trk.reset(); if (L.ws && L.ws.readyState === 1) L.ws.send(JSON.stringify({ type: "reset" })); document.getElementById("l-win").textContent = "None yet."; verdict("idle"); };
  }
  function verdict(kind, extra) {
    const v = document.getElementById("l-verdict"); if (!v) return;
    const m = { idle: ["idle", "▶", "Camera off", "Start the camera to analyse your own video."], ok: ["ok", "✓", "No alert", extra || ""], alert: ["alert", "⚠", "ALERT – likely synthetic face", extra || ""], noface: ["idle", "?", "No face found", extra || "Face the camera; the detector needs one frontal face."], err: ["alert", "✕", "Stopped", extra || ""], caution: ["caution", "!", "No alert – but conditions are poor", extra || ""], aiflag: ["alert", "⚠", "ALERT – looks AI-generated (second detector)", extra || ""] }[kind];
    v.innerHTML = `<div class="verdict ${m[0]}" role="status" aria-live="polite"><div class="ico" aria-hidden="true">${m[1]}</div><div class="sp"><div class="big">${m[2]}</div><div class="muted">${esc(m[3])}</div></div></div>`;
  }
  async function startCam() {
    const btn = document.getElementById("l-start");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      verdict("err", "This browser cannot access the camera (needs http://localhost or HTTPS).");
      VC.alerts.critical({ code: "cam-insecure", title: "Camera not available in this page", body: "Browsers only allow the camera on http://localhost or on HTTPS pages.", steps: ["Open the app as http://localhost:8765 (not by IP address).", "Or use the Video file / Image tabs, which need no camera."], source: "camera" });
      return;
    }
    btn.disabled = true;
    try {
      L.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (e) {
      btn.disabled = false;
      const msg = e.name === "NotAllowedError" ? "Camera permission was denied." : e.name === "NotFoundError" ? "No camera found." : `Camera error: ${e.message}`;
      verdict("err", msg);
      const help = { NotAllowedError: ["Camera access is blocked", ["Click the camera icon in the address bar and choose Allow.", "Reload the page and press Start camera again.", "Windows: Settings → Privacy & security → Camera → allow your browser or the Claude app."]],
        NotFoundError: ["No camera found", ["Plug in or enable a webcam.", "Check that it appears in Windows Device Manager.", "Or use the Video file tab instead."]],
        NotReadableError: ["The camera is busy", ["Close other apps that use the camera (Zoom, Teams, Meet, Camera app).", "Then press Start camera again."]] }[e.name] || ["Camera error", ["Reload the page and try again.", "Or use the Video file tab instead."]];
      VC.alerts.critical({ code: "cam-" + e.name, title: help[0], body: msg, steps: help[1], source: "camera" });
      return;
    }
    L.trk = VC.alerts.tracker(); L.lastAlarmT = null; L.aiFlag = false;
    VC.alerts.notify({ code: "audio-info", level: "info", title: "Only the face video is checked", body: "A cloned voice is not detected. Audio is not analysed.", ttl: 8000, cooldown: 600000 });
    const vid = document.getElementById("l-video"); vid.srcObject = L.stream; await vid.play().catch(() => {});
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/live?run=${encodeURIComponent(L.run)}`);
    L.ws = ws; ws.binaryType = "arraybuffer"; L.pending = false; L.par = null;
    ws.onmessage = (m) => onMsg(JSON.parse(m.data));
    ws.onclose = () => {
      if (L && !L.dead && L.running) {
        stopCam(); verdict("err", "Connection to the server closed.");
        VC.alerts.critical({ code: "ws-closed", title: "Connection to the server lost", body: "Live analysis stopped because the server connection closed.", steps: ["Check that the server window is still open.", "Press Start camera to reconnect."], source: "camera" });
      }
    };
    ws.onerror = () => { if (L && !L.dead) verdict("err", "WebSocket error."); };
    ws.onopen = () => { L.running = true; btn.disabled = false; btn.textContent = "Stop camera"; document.getElementById("l-reset").disabled = false; pump(); };
  }
  function stopCam() {
    if (!L) return;
    L.running = false; clearTimeout(L.timer);
    if (L.ws) { try { L.ws.close(); } catch (e) { /* ignore */ } L.ws = null; }
    if (L.stream) { L.stream.getTracks().forEach((t) => t.stop()); L.stream = null; }
    const b = document.getElementById("l-start"); if (b) { b.textContent = "Start camera"; b.disabled = false; }
    const r = document.getElementById("l-reset"); if (r) r.disabled = true;
    const v = document.getElementById("l-video"); if (v) v.srcObject = null;
    L.hist = [];
  }
  function pump() {
    if (!L || L.dead || !L.running) return;
    const vid = document.getElementById("l-video");
    if (!L.pending && L.ws && L.ws.readyState === 1 && vid && vid.videoWidth) {
      const c = L.cv || (L.cv = document.createElement("canvas"));
      const s = Math.min(1, 640 / vid.videoWidth); c.width = Math.round(vid.videoWidth * s); c.height = Math.round(vid.videoHeight * s);
      c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height);
      L.pending = true;
      c.toBlob((b) => { if (b && L && L.ws && L.ws.readyState === 1) L.ws.send(b); else if (L) L.pending = false; }, "image/jpeg", 0.85);
    }
    L.timer = setTimeout(pump, 250);   // 4 analysed frames per second, never faster than the server answers
  }
  function onMsg(m) {
    if (!L || L.dead) return;
    if (m.type === "ready") { L.par = m.params; document.getElementById("l-info").textContent = `${m.detector} · CUSUM k=${m.params.cusum.k.toFixed(2)} h=${m.params.cusum.h.toFixed(2)}`; return; }
    if (m.type === "error") {
      L.pending = false; verdict("err", m.message);
      if (m.message && /weights|PyTorch/i.test(m.message)) { stopCam(); VC.alerts.critical({ code: "no-weights", title: "Live engine not ready", body: m.message, steps: ["Copy the trained .pt files into the weights folder.", "Open the Live page again and press Check again."], source: "camera" }); }
      else VC.alerts.notify({ code: "frame-err", level: "warn", title: "A frame was skipped", body: m.message, ttl: 6000, cooldown: 10000, source: "camera" });
      return;
    }
    if (m.type === "reset") return;
    if (m.type !== "frame") return;
    L.pending = false;
    const ov = document.getElementById("l-ov"), vid = document.getElementById("l-video"); if (!ov || !vid) return;
    ov.width = vid.clientWidth; ov.height = vid.clientHeight; const g = ov.getContext("2d"); g.clearRect(0, 0, ov.width, ov.height);
    document.getElementById("l-cond").innerHTML = condHtml(m);
    if (L.trk) L.trk.update(m.issues || []);
    if (m.ai) {
      if (m.ai.fresh || !L.aiDrawn) { document.getElementById("l-ai").innerHTML = aiCard(m.ai); L.aiDrawn = true; }
      if (m.ai.flag && !L.aiFlag) aiDialog(m.ai, "camera");
      if (m.ai.state === "soft") VC.alerts.notify({ code: "ai-soft", level: "info", title: "AI check paused – picture too soft", body: "The second detector mistakes blur for AI, so soft frames are skipped.", action: "Improve focus, light or video quality.", ttl: 9000, cooldown: 120000, source: "camera" });
      L.aiFlag = !!m.ai.flag;
    }
    if (!m.face) {
      if (L.aiFlag) verdict("aiflag", `No face found for the face-swap model · second detector: mean AI score ${(m.ai.mean_p * 100).toFixed(0)}%`);
      else verdict("noface", (m.issues || []).some((i) => i.code === "dark") ? "The picture is too dark to find a face." : (m.issues || []).some((i) => i.code === "animated") ? "The picture looks like animation; the face-swap model cannot judge it." : null);
      return;
    }
    // the <video> is letter-boxed (object-fit: contain): map frame pixels to displayed pixels
    const sc = Math.min(ov.width / m.frame_w, ov.height / m.frame_h), ox = (ov.width - m.frame_w * sc) / 2, oy = (ov.height - m.frame_h * sc) / 2;
    const [x, y, w, h] = m.box; g.lineWidth = 3; g.strokeStyle = m.alarm ? "#ff5d73" : "#3ddc97"; g.strokeRect(ox + x * sc, oy + y * sc, w * sc, h * sc);
    L.hist.push({ t: m.t, p: m.p, s: m.cusum }); if (L.hist.length > 60) L.hist.shift();
    const info = `p(fake) ${(m.p * 100).toFixed(0)}% · CUSUM ${m.cusum.toFixed(1)} / ${L.par.cusum.h.toFixed(1)} · window ${m.window_t.toFixed(0)} s of 12 · ${m.ms.toFixed(0)} ms/frame`;
    if (!m.alarm && L.aiFlag) verdict("aiflag", `${info} · second detector: mean AI score ${(m.ai.mean_p * 100).toFixed(0)}%`);
    else verdict(m.alarm ? "alert" : m.reliability === "poor" ? "caution" : "ok", m.reliability === "poor" && !m.alarm ? `${info} · a fake could be missed: ${(m.issues || []).map((i) => i.title.toLowerCase()).join("; ")}` : info);
    if (m.alarm && L.lastAlarmT !== m.alarm_t) {
      L.lastAlarmT = m.alarm_t;
      alarmDialog({ run: L.run, cusum: m.cusum, h: L.par.cusum.h, p: m.p, t: m.alarm_t, issues: m.issues || [], reliability: m.reliability, source: "camera" });
    }
    const t0 = L.hist[0].t, pts = (k) => L.hist.map((r) => [r.t - t0, r[k]]);
    document.getElementById("l-c1").innerHTML = Charts.line({ h: 150, series: [{ name: "p", color: "#4cc9f0", pts: pts("p").map((p) => [p[0], p[1] * 100]) }], hlines: [{ y: 50, label: "", color: "#3a4c7d", dash: "2 4" }], x: { min: 0, max: Math.max(15, L.hist[L.hist.length - 1].t - t0), fmt: (v) => v + "s" }, y: { min: 0, max: 100, fmt: (v) => v + "%" }, margin: { b: 24 } });
    document.getElementById("l-c2").innerHTML = Charts.line({ h: 150, series: [{ name: "S", color: "#7c9cff", pts: pts("s"), fill: true }], hlines: [{ y: L.par.cusum.h, label: "h", color: "#ff5d73" }], x: { min: 0, max: Math.max(15, L.hist[L.hist.length - 1].t - t0), fmt: (v) => v + "s" }, y: { min: 0, max: Math.max(L.par.cusum.h * 1.25, ...L.hist.map((r) => r.s)), fmt: (v) => v.toFixed(0) }, margin: { b: 24 } });
    if (m.closed_window) {
      const w = m.closed_window, box = document.getElementById("l-win");
      if (box.textContent === "None yet.") box.innerHTML = "";
      box.insertAdjacentHTML("afterbegin", `<div class="row" style="justify-content:space-between;padding:4px 0"><span class="mono">${w.start.toFixed(0)}–${w.end.toFixed(0)} s</span><span class="pill ${w.alarm ? "bad" : "good"}">${w.alarm ? `alarm at ${w.alarm_t.toFixed(1)} s` : "no alarm"}</span></div>`);
    }
  }

  function alarmDialog(a) {
    VC.alerts.critical({ code: "deepfake-alarm", title: "Possible deepfake detected",
      body: "The face in this stream looks like the face-swap fakes the model was trained on." + (a.reliability === "poor" ? " Picture conditions are poor, so treat this result as less certain." : ""),
      facts: [["Model", a.run], ["Evidence (CUSUM)", a.cusum == null ? `threshold ${a.h.toFixed(1)} crossed` : `${a.cusum.toFixed(1)} of ${a.h.toFixed(1)} needed`], [a.source === "video" ? "Mean p(fake)" : "p(fake) now", `${(a.p * 100).toFixed(0)}%`], ["Raised at", `${a.t.toFixed(1)} s`], ["Conditions", a.issues.length ? a.issues.map((i) => i.title).join("; ") : "Good"]],
      steps: ["Do not accuse the person – a detector is a decision aid, not proof.", "Ask them to turn their head side to side or pass a hand in front of the face; face swaps often break there.", "Verify by calling them back on a number you already know.", "Do not share sensitive information or approve payments until verified."],
      actions: [{ label: "Acknowledge", primary: true }].concat(a.source === "camera" ? [{ label: "Reset alarm", onClick: () => { const b = document.getElementById("l-reset"); if (b && !b.disabled) b.click(); } }] : []), source: a.source });
  }

  // ------------------------------------------------------------------ file upload (video / image)
  function fileUI(body, kind) {
    body.innerHTML = `<div class="card"><h3>${kind === "video" ? "Analyse a video file" : "Score a single image"}</h3>
      <p class="muted">${kind === "video" ? "MP4, MOV, AVI, MKV or WebM up to 100 MB. The first 60 s are sampled at 4 frames per second." : "JPEG, PNG or WebP. One frame gives only a raw score – the paper's decisions use a CUSUM over several frames."}</p>
      <div class="row"><input type="file" id="l-file" accept="${kind === "video" ? "video/*" : "image/*"}" style="max-width:420px"><button class="btn primary" id="l-go">Analyse</button></div></div><div id="l-res" style="margin-top:16px"></div>`;
    document.getElementById("l-go").onclick = async () => {
      const f = document.getElementById("l-file").files[0], res = document.getElementById("l-res"), btn = document.getElementById("l-go");
      if (!f) { VC.toast("Choose a file first."); return; }
      const fd = new FormData(); fd.append("file", f); fd.append("run", L.run);
      btn.disabled = true; res.innerHTML = '<div class="skeleton" style="height:140px"></div>';
      try {
        const r = await VC.api(kind === "video" ? "/api/live/video" : "/api/live/image", { method: "POST", body: fd });
        if (!L || L.dead) return;
        res.innerHTML = kind === "video" ? videoResult(r) : imageResult(r);
        if (kind === "video") fileAlerts(r); else imageAlerts(r);
      } catch (e) { res.innerHTML = VC.errorBox(e); VC.alerts.fromError(e, kind === "video" ? "Video" : "Image"); } finally { btn.disabled = false; }
    };
  }
  function imgAi(r) {
    if (!r.ai) return null;
    return { state: !r.ai.usable ? "soft" : r.ai.p >= r.ai_flag_at ? "flag" : "clear", mean_p: r.ai.usable ? r.ai.p : null, frames: r.ai.usable ? 1 : 0, skipped: r.ai.usable ? 0 : 1, flag_at: r.ai_flag_at, min_sharp: r.ai_min_sharp, sharp: r.ai.sharp };
  }
  function imageAlerts(r) {
    popIssues(r.issues || [], "image");
    const ai = imgAi(r);
    if (ai && ai.state === "flag") VC.alerts.notify({ code: "img-ai", level: "danger", title: "This image looks AI-generated", body: `Second detector: AI score ${(ai.mean_p * 100).toFixed(0)}%. Third-party model, a hint only.`, action: "Check the source of the image.", ttl: 16000, cooldown: 0, source: "image" });
    if (r.face && r.p >= 0.5) VC.alerts.notify({ code: "img-high", level: "danger", title: "High fake score on this image", body: `p(fake) = ${(r.p * 100).toFixed(0)}%. One image is weak evidence – the paper's decisions use many frames.`, action: "Check a video of the person to confirm.", ttl: 16000, cooldown: 0, source: "image" });
  }
  function fileAlerts(r) {
    if (r.ai && r.ai.flag) aiDialog(r.ai, "video");
    if (!r.scored) { VC.alerts.notify({ code: "vid-noface", level: "warn", title: "No face found in the video", body: `None of the ${r.frames} sampled frames contained a face.`, action: "Use a clip where one face is clearly visible.", ttl: 16000, cooldown: 0, source: "video" }); return; }
    popIssues(r.issues || [], "video");
    const first = r.windows.find((w) => w.alarm);
    if (first) alarmDialog({ run: r.run, cusum: null, h: r.params.cusum.h, p: r.mean_p, t: first.alarm_t, issues: r.issues || [], reliability: r.reliability, source: "video" });
    else if (r.reliability === "poor") VC.alerts.notify({ code: "vid-poor", level: "danger", title: "No alarm – but conditions were poor", body: "The video was in a condition where this detector can miss fakes, so \"no alarm\" is not a clean bill of health.", action: "Repeat with better light or a higher-quality copy of the video.", ttl: 18000, cooldown: 0, source: "video" });
  }
  function imageResult(r) {
    const aiBox = `<div style="margin-top:16px">${aiCard(imgAi(r), true)}</div>`;
    if (!r.face) return `<div class="note">No face was found in this image, so the face-swap model gives no score.</div>${aiBox}<div style="margin-top:16px">${issuesCard(r.issues || [], r.reliability)}</div>`;
    return issuesCard(r.issues || [], r.reliability) + aiBox + `<div class="card" style="margin-top:16px"><div class="verdict ${r.p >= 0.5 ? "alert" : "ok"}"><div class="ico">${r.p >= 0.5 ? "⚠" : "✓"}</div><div class="sp"><div class="big">p(fake) = ${(r.p * 100).toFixed(1)}%</div><div class="muted">logit z = ${r.z.toFixed(2)} · ${r.ms.toFixed(0)} ms · ${esc(r.note)}</div></div></div></div>`;
  }
  function videoResult(r) {
    const aiFlag = !!(r.ai && r.ai.flag), aiBox = `<div style="margin-top:16px">${aiCard(r.ai && r.ai.available ? r.ai : null)}</div>`;
    if (!r.scored) return `${aiFlag ? '<div class="verdict alert"><div class="ico">⚠</div><div class="sp"><div class="big">ALERT – looks AI-generated (second detector)</div><div class="muted">No face was found, so the face-swap model gave no verdict.</div></div></div>' : ""}
      <div class="note" style="margin-top:${aiFlag ? 16 : 0}px">No face was found in any of the ${r.frames} sampled frames, so the face-swap model gives no verdict.</div>${aiBox}<div style="margin-top:16px">${issuesCard(r.issues || [], r.reliability, true)}</div>`;
    const rows = r.rows.filter((x) => x.face);
    const cls = r.any_alarm || aiFlag ? "alert" : r.reliability === "poor" ? "caution" : "ok";
    return `<div class="verdict ${cls}"><div class="ico">${cls === "alert" ? "⚠" : cls === "caution" ? "!" : "✓"}</div><div class="sp"><div class="big">${r.any_alarm ? "ALERT – likely synthetic face" : aiFlag ? "ALERT – looks AI-generated (second detector)" : cls === "caution" ? "No alert – but conditions were poor" : "No alert"}</div>
        <div class="muted">${r.scored} of ${r.frames} frames scored (${r.no_face} without a face) · mean p(fake) ${(r.mean_p * 100).toFixed(0)}% · ${r.duration.toFixed(1)} s</div></div></div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h3>p(fake) over time</h3>${Charts.line({ h: 220, series: [{ name: "p", color: "#4cc9f0", pts: rows.map((x) => [x.t, x.p * 100]) }], hlines: [{ y: 50, label: "", color: "#3a4c7d", dash: "2 4" }], x: { min: 0, max: Math.ceil(r.duration) || 1, fmt: (v) => v + "s" }, y: { min: 0, max: 100, fmt: (v) => v + "%" } })}</div>
      <div class="card"><h3>CUSUM evidence</h3>${Charts.line({ h: 220, series: [{ name: "S", color: "#7c9cff", pts: rows.map((x) => [x.t, x.cusum]), fill: true }], hlines: [{ y: r.params.cusum.h, label: `h = ${r.params.cusum.h.toFixed(1)}`, color: "#ff5d73" }], x: { min: 0, max: Math.ceil(r.duration) || 1, fmt: (v) => v + "s" }, y: { min: 0, max: Math.max(r.params.cusum.h * 1.25, ...rows.map((x) => x.cusum)), fmt: (v) => v.toFixed(0) } })}</div></div>
      ${aiBox}
      <div style="margin-top:16px">${issuesCard(r.issues || [], r.reliability, true)}</div>
      <div class="card" style="margin-top:16px"><h3>12-second windows</h3><div class="tablewrap"><table><thead><tr><th>Window</th><th>Frames</th><th>Verdict</th></tr></thead><tbody>${r.windows.map((w) => `<tr><td class="mono">${w.start.toFixed(0)}–${w.end.toFixed(0)} s${w.partial ? " (partial)" : ""}</td><td class="mono">${w.frames}</td><td><span class="pill ${w.alarm ? "bad" : "good"}">${w.alarm ? `alarm at ${w.alarm_t.toFixed(1)} s` : "no alarm"}</span></td></tr>`).join("")}</tbody></table></div></div>`;
  }
})();
