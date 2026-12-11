import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { playChineseAudio } from '../lib/audio';

export interface CharacterPracticeItem {
  id: string;
  character: string;
  pinyin: string;
  meaningVi: string;
  radical: string;
  strokeCount: number;
  strokeOrderGuideVi: string;
  strokes: string[];
  medians: number[][][];
}

interface Props {
  item: CharacterPracticeItem;
  onComplete?: (result: { characterId: string; totalStrokes: number; mistakes: number }) => void;
}

export function StrokePracticePad({ item, onComplete }: Props) {
  const [mode, setMode] = useState<'animate' | 'practice'>('practice');
  const [animStep, setAnimStep] = useState<number>(item.strokes.length);
  const [isAnimating, setIsAnimating] = useState(false);

  const [currentStrokeIdx, setCurrentStrokeIdx] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [strokeMisses, setStrokeMisses] = useState(0);
  const [userPoints, setUserPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'ok' | 'err'; text: string }>({
    type: 'info',
    text: `Hãy viết nét 1/${item.strokes.length} theo chấm tròn gợi ý màu đỏ.`,
  });

  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    setAnimStep(item.strokes.length);
    setIsAnimating(false);
    setCurrentStrokeIdx(0);
    setMistakes(0);
    setStrokeMisses(0);
    setUserPoints([]);
    setFeedback({
      type: 'info',
      text: `Hãy viết nét 1/${item.strokes.length} theo đúng thứ tự bút thuận.`,
    });
  }, [item.id, item.strokes.length]);

  useEffect(() => {
    if (!isAnimating) return;
    if (animStep >= item.strokes.length) {
      setIsAnimating(false);
      return;
    }
    const timer = setTimeout(() => {
      setAnimStep((s) => s + 1);
    }, 550);
    return () => clearTimeout(timer);
  }, [isAnimating, animStep, item.strokes.length]);

  const startAnimation = () => {
    setMode('animate');
    setAnimStep(0);
    setIsAnimating(true);
  };

  const resetPractice = () => {
    setMode('practice');
    setCurrentStrokeIdx(0);
    setMistakes(0);
    setStrokeMisses(0);
    setUserPoints([]);
    setFeedback({
      type: 'info',
      text: `Bắt đầu lại: viết nét 1/${item.strokes.length}.`,
    });
  };

  const toPadCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 512, y: 512 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 1024;
    const y = ((clientY - rect.top) / rect.height) * 1024;
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (mode !== 'practice' || currentStrokeIdx >= item.strokes.length) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setUserPoints([toPadCoords(e.clientX, e.clientY)]);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawing || mode !== 'practice') return;
    const pt = toPadCoords(e.clientX, e.clientY);
    setUserPoints((prev) => [...prev, pt]);
  };

  const handlePointerUp = () => {
    if (!isDrawing || mode !== 'practice') return;
    setIsDrawing(false);

    if (userPoints.length < 3) {
      setUserPoints([]);
      return;
    }

    const median = item.medians[currentStrokeIdx];
    if (!median || median.length < 2) return;

    const startTarget = { x: median[0][0], y: median[0][1] };
    const endTarget = { x: median[median.length - 1][0], y: median[median.length - 1][1] };
    const userStart = userPoints[0];
    const userEnd = userPoints[userPoints.length - 1];

    const distStart = Math.hypot(userStart.x - startTarget.x, userStart.y - startTarget.y);
    const distEnd = Math.hypot(userEnd.x - endTarget.x, userEnd.y - endTarget.y);

    const targetVecX = endTarget.x - startTarget.x;
    const targetVecY = endTarget.y - startTarget.y;
    const userVecX = userEnd.x - userStart.x;
    const userVecY = userEnd.y - userStart.y;
    const targetLen = Math.hypot(targetVecX, targetVecY) || 1;
    const userLen = Math.hypot(userVecX, userVecY) || 1;
    const cosine = (targetVecX * userVecX + targetVecY * userVecY) / (targetLen * userLen);

    const isValidStroke = distStart < 255 && distEnd < 275 && cosine > 0.32 && userLen > targetLen * 0.35;

    setUserPoints([]);

    if (isValidStroke) {
      const nextIdx = currentStrokeIdx + 1;
      setCurrentStrokeIdx(nextIdx);
      setStrokeMisses(0);

      if (nextIdx >= item.strokes.length) {
        const acc = Math.round((item.strokes.length / (item.strokes.length + mistakes)) * 100);
        setFeedback({
          type: 'ok',
          text: `Xuất sắc! Đã hoàn thành chữ “${item.character}” với độ chính xác ${acc}%.`,
        });
        playChineseAudio(item.character);
        onComplete?.({
          characterId: item.id,
          totalStrokes: item.strokes.length,
          mistakes,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Chính xác nét ${nextIdx}/${item.strokes.length}! Tiếp tục nét ${nextIdx + 1}.`,
        });
      }
    } else {
      const nextMistakes = mistakes + 1;
      const nextMisses = strokeMisses + 1;
      setMistakes(nextMistakes);
      setStrokeMisses(nextMisses);
      setFeedback({
        type: 'err',
        text: `Chưa khớp nét ${currentStrokeIdx + 1}: hãy đặt bút tại chấm tròn đỏ và kéo theo hướng mũi tên mảnh.`,
      });
    }
  };

  const activeMedian =
    mode === 'practice' && currentStrokeIdx < item.medians.length
      ? item.medians[currentStrokeIdx]
      : null;

  const userPolyline = userPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const completedPractice = currentStrokeIdx >= item.strokes.length;

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <span className="hanzi" style={{ fontSize: '2.2rem' }}>{item.character}</span>
            <span className="pinyin" style={{ fontSize: '1.2rem' }}>{item.pinyin}</span>
            <span style={{ fontWeight: 600 }}>{item.meaningVi}</span>
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            Bộ thủ: <strong>{item.radical}</strong> · Tổng số nét: <strong>{item.strokeCount} nét</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => playChineseAudio(item.character)}
          >
            <Volume2 size={16} /> Phát âm
          </button>
          <button type="button" className="btn btn-outline" onClick={startAnimation}>
            <Play size={16} /> Xem hoạt ảnh nét
          </button>
          <button type="button" className="btn btn-primary" onClick={resetPractice}>
            <RotateCcw size={16} /> Tự viết lại
          </button>
        </div>
      </div>

      <div
        style={{
          background: 'var(--bg-elevated)',
          padding: '10px 14px',
          borderRadius: 10,
          fontSize: '0.88rem',
        }}
      >
        <strong>Quy tắc bút thuận:</strong> {item.strokeOrderGuideVi}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <svg
          ref={svgRef}
          viewBox="0 0 1024 1024"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{
            width: '100%',
            maxWidth: 320,
            aspectRatio: '1 / 1',
            background: 'var(--bg-surface)',
            border: '2px solid var(--brand-red)',
            borderRadius: 16,
            touchAction: 'none',
            cursor: mode === 'practice' && !completedPractice ? 'crosshair' : 'default',
          }}
        >
          {/* Traditional Mi-Zi-Ge Rice Grid guidelines */}
          <line x1="0" y1="512" x2="1024" y2="512" stroke="var(--border-subtle)" strokeWidth="4" strokeDasharray="16,12" />
          <line x1="512" y1="0" x2="512" y2="1024" stroke="var(--border-subtle)" strokeWidth="4" strokeDasharray="16,12" />
          <line x1="0" y1="0" x2="1024" y2="1024" stroke="var(--border-subtle)" strokeWidth="3" strokeDasharray="16,16" opacity="0.6" />
          <line x1="1024" y1="0" x2="0" y2="1024" stroke="var(--border-subtle)" strokeWidth="3" strokeDasharray="16,16" opacity="0.6" />

          {/* Ghost background guide strokes */}
          {item.strokes.map((d, idx) => (
            <path
              key={`ghost-${idx}`}
              d={d}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="66"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.55}
            />
          ))}

          {/* Rendered completed strokes */}
          {item.strokes.map((d, idx) => {
            const visible =
              mode === 'animate' ? idx < animStep : idx < currentStrokeIdx;
            if (!visible) return null;
            const isLatestAnim = mode === 'animate' && idx === animStep - 1 && isAnimating;
            return (
              <path
                key={`done-${idx}`}
                d={d}
                fill="none"
                stroke={isLatestAnim ? '#d91e1d' : 'var(--text-primary)'}
                strokeWidth="68"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Starting dot & hint median when practicing */}
          {activeMedian && (
            <>
              {strokeMisses >= 1 && (
                <polyline
                  points={activeMedian.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}
                  fill="none"
                  stroke="#d91e1d"
                  strokeWidth="16"
                  strokeDasharray="24,18"
                  strokeLinecap="round"
                />
              )}
              <circle
                cx={activeMedian[0][0]}
                cy={activeMedian[0][1]}
                r="34"
                fill="#d91e1d"
                opacity="0.88"
              />
            </>
          )}

          {/* Active user brush trail */}
          {userPoints.length > 1 && (
            <polyline
              points={userPolyline}
              fill="none"
              stroke="#d91e1d"
              strokeWidth="56"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>

        <div
          style={{
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: '0.9rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background:
              feedback.type === 'ok'
                ? 'var(--success-bg)'
                : feedback.type === 'err'
                  ? 'var(--danger-bg)'
                  : 'var(--bg-elevated)',
            color:
              feedback.type === 'ok'
                ? 'var(--success)'
                : feedback.type === 'err'
                  ? 'var(--danger)'
                  : 'var(--text-primary)',
          }}
        >
          {completedPractice ? <CheckCircle2 size={18} /> : <Sparkles size={18} />}
          <span>{feedback.text}</span>
        </div>
      </div>
    </div>
  );
}
