import { useEffect, useRef, useState } from 'react';
import { loadImage, redact } from '../utils';

interface Props {
  image: string;
  /** true when re-editing an existing step's image */
  editing?: boolean;
  onDone: (image: string) => void;
  onClose: () => void;
}

interface Sel {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

type Tool = 'crop' | 'mosaic' | 'fill';

const TOOL_LABELS: Record<Tool, string> = { crop: '자르기', mosaic: '모자이크', fill: '색상자' };

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;

export default function CropModal({ image: initialImage, editing, onDone, onClose }: Props) {
  // Mosaic / color box are burned into this working copy; only it is ever saved.
  const [image, setImage] = useState(initialImage);
  const [tool, setTool] = useState<Tool>('crop');
  const [fillColor, setFillColor] = useState('#000000');
  // Redactions run in order on the latest image; confirm waits for them so none is dropped.
  const pendingRef = useRef<Promise<string>>(Promise.resolve(initialImage));
  const [sel, setSel] = useState<Sel | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [baseW, setBaseW] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Base fit width so the whole image is visible at zoom = 1
  function onImgLoad() {
    const img = imgRef.current!;
    const vp = viewportRef.current!;
    const maxW = vp.clientWidth;
    const maxH = vp.clientHeight;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    setBaseW(Math.max(80, img.naturalWidth * scale));
  }

  function norm(e: React.PointerEvent): { x: number; y: number } {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }

  function onPointerDown(e: React.PointerEvent) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer capture is best-effort (can fail for synthetic events)
    }
    const p = norm(e);
    setSel({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    setDragging(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragging || !sel) return;
    const p = norm(e);
    setSel({ ...sel, x2: p.x, y2: p.y });
  }

  function onPointerUp() {
    setDragging(false);
    if (sel) {
      const w = Math.abs(sel.x2 - sel.x1);
      const h = Math.abs(sel.y2 - sel.y1);
      if (w < 0.02 || h < 0.02) {
        setSel(null);
      } else if (tool !== 'crop') {
        const r = { x: Math.min(sel.x1, sel.x2), y: Math.min(sel.y1, sel.y2), w, h };
        const fill = tool === 'fill' ? fillColor : undefined;
        const prev = pendingRef.current;
        const next = prev.then((img) => redact(img, r, fill));
        pendingRef.current = next.catch((err) => {
          alert('이미지 편집에 실패했습니다: ' + (err instanceof Error ? err.message : String(err)));
          return prev;
        });
        next.then(setImage, () => {});
        setSel(null);
      }
    }
  }

  async function confirm(cropped: boolean) {
    const latest = await pendingRef.current;
    if (!cropped || !sel) {
      onDone(latest);
      return;
    }
    const img = await loadImage(latest);
    const x = Math.min(sel.x1, sel.x2) * img.naturalWidth;
    const y = Math.min(sel.y1, sel.y2) * img.naturalHeight;
    const w = Math.abs(sel.x2 - sel.x1) * img.naturalWidth;
    const h = Math.abs(sel.y2 - sel.y1) * img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
    onDone(canvas.toDataURL('image/png'));
  }

  function bumpZoom(delta: number) {
    setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z + delta) * 100) / 100)));
  }

  const selStyle = sel
    ? {
        left: `${Math.min(sel.x1, sel.x2) * 100}%`,
        top: `${Math.min(sel.y1, sel.y2) * 100}%`,
        width: `${Math.abs(sel.x2 - sel.x1) * 100}%`,
        height: `${Math.abs(sel.y2 - sel.y1) * 100}%`,
      }
    : undefined;

  const displayW = baseW > 0 ? baseW * zoom : undefined;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal capture-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{editing ? '이미지 편집' : '사용할 영역 선택'}</h3>
          <button className="icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="crop-zoom">
          <div className="action-picker compact">
            {(Object.keys(TOOL_LABELS) as Tool[]).map((t) => (
              <button
                key={t}
                className={'chip' + (tool === t ? ' active' : '')}
                onClick={() => {
                  setTool(t);
                  setSel(null);
                }}
              >
                {TOOL_LABELS[t]}
              </button>
            ))}
          </div>
          {tool === 'fill' && (
            <input
              className="color-input"
              type="color"
              value={fillColor}
              onChange={(e) => setFillColor(e.target.value)}
              title="상자 색"
            />
          )}
        </div>
        <p className="crop-hint">
          {tool === 'crop'
            ? '드래그해서 사용할 영역을 선택하세요. 확대/축소로 세밀하게 자를 수 있고, 선택하지 않으면 전체 이미지가 사용됩니다.'
            : '가릴 영역을 드래그하세요. 저장하면 이미지 자체가 바뀌어 원본은 복구할 수 없습니다.'}
        </p>

        <div className="crop-zoom">
          <button className="icon-btn zoom-btn" onClick={() => bumpZoom(-0.25)} title="축소">
            −
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="zoom-slider"
          />
          <button className="icon-btn zoom-btn" onClick={() => bumpZoom(0.25)} title="확대">
            ＋
          </button>
          <span className="zoom-val">{Math.round(zoom * 100)}%</span>
          <button className="btn ghost small" onClick={() => setZoom(1)}>
            맞춤
          </button>
        </div>

        <div className="crop-viewport" ref={viewportRef}>
          <div
            className="crop-stage"
            ref={stageRef}
            style={displayW ? { width: `${displayW}px` } : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            <img
              ref={imgRef}
              src={image}
              alt="캡처"
              draggable={false}
              onLoad={onImgLoad}
              style={{ width: '100%', display: 'block' }}
            />
            {sel && selStyle && (
              <div
                className="crop-sel"
                style={tool === 'fill' ? { ...selStyle, background: fillColor } : selStyle}
              />
            )}
          </div>
        </div>

        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>
            취소
          </button>
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={() => confirm(false)}>
            전체 사용
          </button>
          <button className="btn primary" disabled={!sel || tool !== 'crop'} onClick={() => confirm(true)}>
            선택 영역 사용
          </button>
        </div>
      </div>
    </div>
  );
}
