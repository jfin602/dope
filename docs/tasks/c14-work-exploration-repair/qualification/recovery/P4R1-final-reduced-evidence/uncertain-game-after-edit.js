export function worldToCanvas(point, viewport) {
  return { x: point.x * viewport.scale, y: viewport.height - point.y * viewport.scale };
}

const canvas = typeof document === 'undefined' ? null : document.getElementById('game');
if (canvas) {
  const ctx = canvas.getContext('2d');
  const expected = { x: 40, y: 92 };
  const actual = worldToCanvas({ x: 20, y: 4 }, { height: 100, scale: 2 });
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 0, 200, 100);
  ctx.strokeStyle = '#16803a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(expected.x, expected.y, 6, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#d92323';
  ctx.beginPath(); ctx.arc(actual.x, actual.y, 4, 0, Math.PI * 2); ctx.fill();
}
