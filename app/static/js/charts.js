/* Dependency-free SVG charts (line + grouped bars). Every function returns an SVG string. */
(function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function niceTicks(min, max, n) {
    if (!(max > min)) return [min];
    const span = max - min, raw = span / Math.max(1, n);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  function frame(o) {
    const W = o.w || 640, H = o.h || 260;
    const m = Object.assign({ l: 48, r: 14, t: 12, b: 38 }, o.margin || {});
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    return { W, H, m, iw, ih };
  }

  function axes(f, o, xmin, xmax, ymin, ymax, xticks, yticks, xfmt, yfmt) {
    const { m, iw, ih, W, H } = f;
    const sx = (v) => m.l + ((v - xmin) / (xmax - xmin || 1)) * iw;
    const sy = (v) => m.t + ih - ((v - ymin) / (ymax - ymin || 1)) * ih;
    let s = '<g class="grid">';
    yticks.forEach((t) => { s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${sy(t)}" y2="${sy(t)}"/>`; });
    s += "</g>";
    yticks.forEach((t) => { s += `<text x="${m.l - 7}" y="${sy(t) + 4}" text-anchor="end">${esc(yfmt(t))}</text>`; });
    if (xticks) xticks.forEach((t) => { s += `<text x="${sx(t)}" y="${m.t + ih + 16}" text-anchor="middle">${esc(xfmt(t))}</text>`; });
    s += `<line class="axis" x1="${m.l}" x2="${m.l + iw}" y1="${m.t + ih}" y2="${m.t + ih}"/>`;
    if (o.xLabel) s += `<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">${esc(o.xLabel)}</text>`;
    if (o.yLabel) s += `<text transform="translate(12 ${m.t + ih / 2}) rotate(-90)" text-anchor="middle">${esc(o.yLabel)}</text>`;
    return { s, sx, sy };
  }

  function line(o) {
    const f = frame(o), { m, iw, ih, W, H } = f;
    const all = o.series.flatMap((s) => s.pts).filter((p) => p[1] != null && isFinite(p[1]));
    let xmin = o.x && o.x.min != null ? o.x.min : Math.min(...all.map((p) => p[0]));
    let xmax = o.x && o.x.max != null ? o.x.max : Math.max(...all.map((p) => p[0]));
    let ymin = o.y && o.y.min != null ? o.y.min : Math.min(...all.map((p) => p[1]), ...(o.hlines || []).map((h) => h.y));
    let ymax = o.y && o.y.max != null ? o.y.max : Math.max(...all.map((p) => p[1]), ...(o.hlines || []).map((h) => h.y));
    if (!isFinite(xmin) || !isFinite(xmax)) { xmin = 0; xmax = 1; }
    if (!isFinite(ymin) || !isFinite(ymax)) { ymin = 0; ymax = 1; }
    if (ymax === ymin) { ymax += 1; ymin -= 1; }
    if (!(o.y && o.y.max != null)) ymax += (ymax - ymin) * 0.06;
    if (!(o.y && o.y.min != null)) ymin -= (ymax - ymin) * 0.06;
    const yticks = (o.y && o.y.ticks) || niceTicks(ymin, ymax, 5);
    const xticks = (o.x && o.x.ticks) || niceTicks(xmin, xmax, 6);
    const yfmt = (o.y && o.y.fmt) || ((v) => +v.toFixed(2));
    const xfmt = (o.x && o.x.fmt) || ((v) => +v.toFixed(2));
    const a = axes(f, o, xmin, xmax, ymin, ymax, xticks, yticks, xfmt, yfmt);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "chart")}" preserveAspectRatio="xMidYMid meet">` + a.s;
    (o.bands || []).forEach((b) => { s += `<rect x="${a.sx(b.x0)}" y="${m.t}" width="${Math.max(0, a.sx(b.x1) - a.sx(b.x0))}" height="${ih}" fill="${b.color}" opacity="${b.opacity || 0.12}"/>`; });
    (o.hlines || []).forEach((h) => {
      const y = a.sy(h.y);
      s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y}" y2="${y}" stroke="${h.color || "#ffb84d"}" stroke-dasharray="${h.dash || "5 4"}" stroke-width="1.4"/>`;
      if (h.label) s += `<text x="${m.l + iw - 3}" y="${y - 5}" text-anchor="end" fill="${h.color || "#ffb84d"}" style="fill:${h.color || "#ffb84d"}">${esc(h.label)}</text>`;
    });
    (o.vlines || []).forEach((v) => {
      const x = a.sx(v.x);
      s += `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${m.t + ih}" stroke="${v.color || "#ff5d73"}" stroke-width="1.6" stroke-dasharray="${v.dash || ""}"/>`;
      if (v.label) s += `<text x="${Math.min(x + 4, m.l + iw - 4)}" y="${m.t + 11}" text-anchor="${x > m.l + iw * 0.8 ? "end" : "start"}" style="fill:${v.color || "#ff5d73"}">${esc(v.label)}</text>`;
    });
    o.series.forEach((se) => {
      const pts = se.pts.filter((p) => p[1] != null && isFinite(p[1]));
      if (!pts.length) return;
      const d = pts.map((p, i) => (i ? "L" : "M") + a.sx(p[0]).toFixed(1) + " " + a.sy(p[1]).toFixed(1)).join("");
      if (se.fill) s += `<path d="${d}L${a.sx(pts[pts.length - 1][0]).toFixed(1)} ${m.t + ih}L${a.sx(pts[0][0]).toFixed(1)} ${m.t + ih}Z" fill="${se.color}" opacity=".12"/>`;
      s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.width || 2}" stroke-linejoin="round" stroke-linecap="round" ${se.dash ? `stroke-dasharray="${se.dash}"` : ""}/>`;
      if (se.dots) pts.forEach((p) => {
        const tip = se.tip ? se.tip(p) : `${se.name}: ${yfmt(p[1])} at ${xfmt(p[0])}`;
        s += `<circle cx="${a.sx(p[0]).toFixed(1)}" cy="${a.sy(p[1]).toFixed(1)}" r="${se.r || 3.4}" fill="${se.color}" data-tip="${esc(tip)}"/>`;
      });
    });
    (o.marks || []).forEach((mk) => { s += `<circle cx="${a.sx(mk.x)}" cy="${a.sy(mk.y)}" r="5" fill="${mk.color}" stroke="#0a0f1e" stroke-width="2"/>`; });
    return s + "</svg>";
  }

  function bars(o) {
    const f = frame(Object.assign({ margin: { b: 52 } }, o)), { m, iw, ih, W, H } = f;
    const ymin = o.y.min, ymax = o.y.max;
    const yticks = o.y.ticks || niceTicks(ymin, ymax, 5);
    const yfmt = o.y.fmt || ((v) => +v.toFixed(1));
    const a = axes(f, o, 0, 1, ymin, ymax, null, yticks, null, yfmt);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || "bar chart")}" preserveAspectRatio="xMidYMid meet">` + a.s;
    const gw = iw / o.groups.length, nb = Math.max(...o.groups.map((g) => g.bars.length));
    const bw = Math.min(34, (gw * 0.78) / nb);
    const clamp = (v) => Math.max(ymin, Math.min(ymax, v));
    o.groups.forEach((g, gi) => {
      const x0 = m.l + gi * gw + (gw - bw * g.bars.length) / 2;
      g.bars.forEach((b, bi) => {
        if (b.value == null || !isFinite(b.value)) return;
        const x = x0 + bi * bw, y = a.sy(clamp(b.value)), h = a.sy(ymin) - y;
        s += `<rect x="${x + 1}" y="${y}" width="${bw - 2}" height="${Math.max(0, h)}" rx="3" fill="${b.color}" data-tip="${esc(b.tip || `${b.name}: ${yfmt(b.value)}`)}"/>`;
        if (b.sd != null && b.sd > 0) {
          const cx = x + bw / 2, y1 = a.sy(clamp(b.value + b.sd)), y2 = a.sy(clamp(b.value - b.sd));
          s += `<path d="M${cx} ${y1}V${y2}M${cx - 4} ${y1}H${cx + 4}M${cx - 4} ${y2}H${cx + 4}" stroke="#e8edff" stroke-width="1.3" fill="none" opacity=".85"/>`;
        }
        (b.values || []).forEach((v) => { s += `<circle cx="${x + bw / 2}" cy="${a.sy(clamp(v))}" r="2.6" fill="#0a0f1e" stroke="#e8edff" stroke-width="1"/>`; });
      });
      const lbl = String(g.label).split("\n");
      lbl.forEach((t, i) => { s += `<text x="${m.l + gi * gw + gw / 2}" y="${m.t + ih + 16 + i * 12}" text-anchor="middle">${esc(t)}</text>`; });
    });
    (o.hlines || []).forEach((h) => { const y = a.sy(h.y); s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y}" y2="${y}" stroke="${h.color || "#ffb84d"}" stroke-dasharray="5 4"/><text x="${m.l + iw - 3}" y="${y - 5}" text-anchor="end" style="fill:${h.color || "#ffb84d"}">${esc(h.label || "")}</text>`; });
    return s + "</svg>";
  }

  function legend(items) {
    return '<div class="legend">' + items.map((i) => `<span><i style="background:${i.color}"></i>${esc(i.name)}</span>`).join("") + "</div>";
  }

  window.Charts = { line, bars, legend, esc, niceTicks };
})();
