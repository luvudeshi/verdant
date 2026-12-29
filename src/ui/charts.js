// Tiny canvas sparkline renderer for the dashboard.
export function sparkline(canvas, values, color = '#c4ec6c') {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (values.length < 2) return;
  const max = Math.max(...values), min = Math.min(0, ...values);
  const span = max - min || 1;
  const x = i => (i / (values.length - 1)) * (w - 2) + 1;
  const y = v => h - 2 - ((v - min) / span) * (h - 5);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
  g.beginPath();
  g.moveTo(x(0), h);
  values.forEach((v, i) => g.lineTo(x(i), y(v)));
  g.lineTo(x(values.length - 1), h);
  g.closePath();
  g.fillStyle = grad; g.fill();
  g.beginPath();
  values.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
  g.strokeStyle = color; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
  const lx = x(values.length - 1), ly = y(values[values.length - 1]);
  g.beginPath(); g.arc(lx, ly, 2.4, 0, Math.PI * 2); g.fillStyle = color; g.fill();
}
