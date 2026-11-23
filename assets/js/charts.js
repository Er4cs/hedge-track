/* charts.js — minimalistische SVG-Diagramme ohne externe Abhängigkeiten. */

const HedgeCharts = (function () {
  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs) {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  function fmtShort(n) {
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (abs >= 1000) return sign + (abs / 1000).toFixed(1).replace('.', ',') + 'k';
    return sign + abs.toFixed(0);
  }

  /**
   * Balkendiagramm: Ergebnis pro Periode. data: [{label, value}]
   * Positive Balken wachsen nach oben, negative nach unten von der Nulllinie.
   */
  function barChart(data, opts) {
    opts = opts || {};
    const width = opts.width || 600;
    const height = opts.height || 180;
    const padL = 36, padR = 8, padT = 10, padB = 24;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height: height, class: 'hedge-chart' });

    if (data.length === 0) {
      const t = el('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle', class: 'chart-empty' });
      t.textContent = 'Keine Daten';
      svg.appendChild(t);
      return svg;
    }

    const maxAbs = Math.max(1, ...data.map((d) => Math.abs(d.value)));
    const zeroY = padT + plotH / 2;
    const scale = (plotH / 2 - 4) / maxAbs;

    svg.appendChild(el('line', { x1: padL, y1: zeroY, x2: width - padR, y2: zeroY, class: 'chart-axis' }));

    const barW = Math.min(40, plotW / data.length * 0.6);
    const step = plotW / data.length;

    data.forEach((d, i) => {
      const cx = padL + step * i + step / 2;
      const barH = Math.abs(d.value) * scale;
      const y = d.value >= 0 ? zeroY - barH : zeroY;
      const rect = el('rect', {
        x: cx - barW / 2, y: y, width: barW, height: Math.max(barH, 0.5),
        class: d.value >= 0 ? 'bar bar-pos' : 'bar bar-neg',
      });
      svg.appendChild(rect);

      const valLabel = el('text', {
        x: cx, y: d.value >= 0 ? y - 4 : y + barH + 12,
        'text-anchor': 'middle', class: 'chart-value',
      });
      valLabel.textContent = fmtShort(d.value);
      svg.appendChild(valLabel);

      const lbl = el('text', { x: cx, y: height - 6, 'text-anchor': 'middle', class: 'chart-label' });
      lbl.textContent = d.label;
      svg.appendChild(lbl);
    });

    return svg;
  }

  /**
   * Liniendiagramm: zwei Serien (EK / Funded) über Einträge.
   * series: [{label, points: [number,...], dashed: boolean}]
   */
  function lineChart(series, opts) {
    opts = opts || {};
    const width = opts.width || 600;
    const height = opts.height || 160;
    const padL = 44, padR = 10, padT = 12, padB = 12;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height: height, class: 'hedge-chart' });

    const allValues = series.flatMap((s) => s.points);
    if (allValues.length === 0) {
      const t = el('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle', class: 'chart-empty' });
      t.textContent = 'Keine Daten';
      svg.appendChild(t);
      return svg;
    }
    const minV = Math.min(...allValues);
    const maxV = Math.max(...allValues);
    const range = maxV - minV || 1;
    const n = Math.max(...series.map((s) => s.points.length)) - 1 || 1;

    function xAt(i) { return padL + (plotW * i) / n; }
    function yAt(v) { return padT + plotH - ((v - minV) / range) * plotH; }

    svg.appendChild(el('text', { x: 2, y: padT + 4, class: 'chart-label' })).textContent = fmtShort(maxV);
    svg.appendChild(el('text', { x: 2, y: height - padB, class: 'chart-label' })).textContent = fmtShort(minV);

    series.forEach((s) => {
      const d = s.points.map((v, i) => (i === 0 ? 'M' : 'L') + xAt(i) + ' ' + yAt(v)).join(' ');
      const path = el('path', { d, class: 'line' + (s.dashed ? ' line-dashed' : '') });
      svg.appendChild(path);
    });

    return svg;
  }

  return { barChart, lineChart };
})();
