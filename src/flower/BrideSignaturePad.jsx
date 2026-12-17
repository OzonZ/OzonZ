import { useCallback, useEffect, useRef, useState } from 'react';

function drawStrokes(canvas, strokes, sealed) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(120, Math.round(rect.width || 190));
  const cssH = Math.max(48, Math.round(rect.height || 66));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  if (!strokes || strokes.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = sealed ? '#ffe4f2' : '#ffd4ea';
  ctx.shadowColor = sealed ? 'rgba(250, 98, 168, 0.85)' : 'rgba(250, 98, 168, 0.65)';
  ctx.shadowBlur = sealed ? 8 : 6;
  ctx.lineWidth = 2.25;

  for (let s = 0; s < strokes.length; s++) {
    const pts = strokes[s];
    if (!pts || pts.length === 0) continue;
    ctx.beginPath();
    if (pts.length === 1) {
      const [x, y] = pts[0];
      ctx.fillStyle = ctx.strokeStyle;
      ctx.arc(x * cssW, y * cssH, 1.4, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(pts[0][0] * cssW, pts[0][1] * cssH);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i][0] + pts[i + 1][0]) * 0.5) * cssW;
      const my = ((pts[i][1] + pts[i + 1][1]) * 0.5) * cssH;
      ctx.quadraticCurveTo(pts[i][0] * cssW, pts[i][1] * cssH, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * cssW, last[1] * cssH);
    ctx.stroke();
  }
  ctx.restore();
}

export default function BrideSignaturePad({
  visible,
  opacity,
  liftPx,
  signature,
  onSignatureChange,
}) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const strokesRef = useRef(signature.strokes);
  const [justSealed, setJustSealed] = useState(false);

  const { strokes, sealed } = signature;

  // Keep ref in sync and redraw whenever strokes, sealed state, or visibility updates
  useEffect(() => {
    strokesRef.current = strokes;
    drawStrokes(canvasRef.current, strokes, sealed);
  }, [strokes, sealed, visible]);

  useEffect(() => {
    const onResize = () => drawStrokes(canvasRef.current, strokesRef.current, sealed);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [sealed]);

  const getNormPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return [0.5, 0.5];
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(rect.width, 1)));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(rect.height, 1)));
    return [x, y];
  };

  const handlePointerDown = (e) => {
    if (!visible || sealed) return;
    e.stopPropagation();
    drawingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getNormPoint(e);
    const next = [...strokesRef.current, [pt]];
    strokesRef.current = next;
    drawStrokes(canvasRef.current, next, false);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || sealed) return;
    e.stopPropagation();
    const pt = getNormPoint(e);
    const cur = strokesRef.current;
    const activeStroke = cur[cur.length - 1];
    if (!activeStroke) return;
    const prev = activeStroke[activeStroke.length - 1];
    const dist = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
    if (dist < 0.008) return;
    activeStroke.push(pt);
    drawStrokes(canvasRef.current, cur, false);
  };

  const finishStroke = useCallback(
    (e) => {
      if (!drawingRef.current) return;
      e?.stopPropagation?.();
      drawingRef.current = false;
      const snapshot = strokesRef.current.map((s) => s.slice());
      onSignatureChange({ strokes: snapshot, sealed: false });
    },
    [onSignatureChange]
  );

  const handleClear = (e) => {
    e.stopPropagation();
    strokesRef.current = [];
    setJustSealed(false);
    drawStrokes(canvasRef.current, [], false);
    onSignatureChange({ strokes: [], sealed: false });
  };

  const handleSeal = (e) => {
    e.stopPropagation();
    if (strokesRef.current.length === 0) return;
    const snapshot = strokesRef.current.map((s) => s.slice());
    setJustSealed(true);
    onSignatureChange({ strokes: snapshot, sealed: true });
    setTimeout(() => setJustSealed(false), 1800);
  };

  const hasInk = strokes.length > 0;
  const interactive = visible && opacity > 0.45;

  return (
    <div
      className="fl-bride-consent"
      style={{
        opacity,
        transform: `translate3d(0, ${liftPx.toFixed(1)}px, 0)`,
        pointerEvents: interactive ? 'auto' : 'none',
      }}
      onWheel={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="fl-bride-label">เซ็นยินยอมเป็นเจ้าสาวของ Non ♡</div>

      <div
        className={`fl-sig-box ${sealed ? 'is-sealed' : ''} ${justSealed ? 'is-sparkling' : ''}`}
      >
        <canvas
          ref={canvasRef}
          className="fl-sig-canvas"
          aria-label="Signature pad to consent to be Non's bride"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />

        {!hasInk && (
          <span className="fl-sig-placeholder" aria-hidden="true">
            เซ็นตรงนี้ได้เลย ♡
          </span>
        )}

        <span className="fl-sig-baseline" aria-hidden="true" />

        {justSealed && (
          <span className="fl-sig-burst" aria-hidden="true">
            <span>♡</span>
            <span>✦</span>
            <span>♥</span>
            <span>✦</span>
            <span>♡</span>
          </span>
        )}
      </div>

      <div className="fl-sig-footer">
        {sealed ? (
          <span className="fl-sig-confirmed">♡ signed forever · Non&apos;s bride</span>
        ) : hasInk ? (
          <div className="fl-sig-actions">
            <button type="button" className="fl-sig-btn" onClick={handleClear}>
              ลบ
            </button>
            <button
              type="button"
              className="fl-sig-btn is-primary"
              onClick={handleSeal}
            >
              ยินยอม ♡
            </button>
          </div>
        ) : (
          <span className="fl-sig-hint">วาดลายเซ็นด้วยนิ้วหรือเมาส์</span>
        )}
      </div>
    </div>
  );
}
