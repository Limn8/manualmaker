export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'manual';
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다'));
    img.src = src;
  });
}

/** Fit (sw, sh) into (dw, dh), centered. Returns draw rect. */
export function fitRect(
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}

/**
 * Pixelate (or solid-fill, when `fill` is given) a normalized region of a
 * data-URL image. Returns a new flattened data URL — the original pixels are gone.
 */
export async function redact(
  src: string,
  r: { x: number; y: number; w: number; h: number },
  fill?: string,
): Promise<string> {
  const img = await loadImage(src);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const x = Math.round(r.x * W);
  const y = Math.round(r.y * H);
  const w = Math.max(1, Math.round(r.w * W));
  const h = Math.max(1, Math.round(r.h * H));
  const mime = /^data:(image\/(?:jpeg|webp))/.exec(src)?.[1] ?? 'image/png';
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    return canvas.toDataURL(mime, 0.95);
  }
  const block = Math.max(6, Math.round(Math.max(W, H) / 80));
  const sw = Math.max(1, Math.round(w / block));
  const sh = Math.max(1, Math.round(h / block));
  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  small.getContext('2d')!.drawImage(canvas, x, y, w, h, 0, 0, sw, sh);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, sw, sh, x, y, w, h);
  return canvas.toDataURL(mime, 0.95);
}

/** Draw numbered boxes onto a canvas where the image occupies (dx, dy, w, h). */
export function drawMarks(
  ctx: CanvasRenderingContext2D,
  marks: { x: number; y: number; w: number; h: number; num: number }[] | undefined,
  dx: number,
  dy: number,
  w: number,
  h: number,
  color: string,
  shape: string,
  lineWidth: number,
): void {
  if (!marks) return;
  for (const m of marks) {
    const bx = dx + m.x * w;
    const by = dy + m.y * h;
    const bw = m.w * w;
    const bh = m.h * h;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    if (shape === 'circle') ctx.ellipse(bx + bw / 2, by + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(bx, by, bw, bh, shape === 'rounded' ? lineWidth * 3 : 0);
    ctx.stroke();
    const r = lineWidth * 3.2;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(r * 1.15)}px "Pretendard Variable", Pretendard, "Segoe UI", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.num), bx, by + 1);
    ctx.restore();
  }
}
