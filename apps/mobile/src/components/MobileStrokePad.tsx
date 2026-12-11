import React, { useMemo, useState } from 'react';
import { PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';

export interface MobileCharacterItem {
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
  item: MobileCharacterItem;
  dark: boolean;
  onSpeak: (text: string) => void;
}

const PAD_SIZE = 280;

export function MobileStrokePad({ item, dark, onSpeak }: Props) {
  const [strokeIdx, setStrokeIdx] = useState(0);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [feedback, setFeedback] = useState(
    `Viết nét 1/${item.strokes.length} bắt đầu từ chấm tròn đỏ.`
  );

  const to1024 = (px: number, py: number) => ({
    x: Math.max(0, Math.min(1024, (px / PAD_SIZE) * 1024)),
    y: Math.max(0, Math.min(1024, (py / PAD_SIZE) * 1024)),
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => strokeIdx < item.strokes.length,
        onMoveShouldSetPanResponder: () => strokeIdx < item.strokes.length,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setPoints([to1024(locationX, locationY)]);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setPoints((prev) => [...prev, to1024(locationX, locationY)]);
        },
        onPanResponderRelease: () => {
          setPoints((currentPts) => {
            if (currentPts.length >= 3 && strokeIdx < item.medians.length) {
              const med = item.medians[strokeIdx];
              const startTarget = med[0];
              const endTarget = med[med.length - 1];
              const uStart = currentPts[0];
              const uEnd = currentPts[currentPts.length - 1];
              const dStart = Math.hypot(uStart.x - startTarget[0], uStart.y - startTarget[1]);
              const dEnd = Math.hypot(uEnd.x - endTarget[0], uEnd.y - endTarget[1]);

              if (dStart < 280 && dEnd < 300) {
                const next = strokeIdx + 1;
                setStrokeIdx(next);
                if (next >= item.strokes.length) {
                  setFeedback(`Hoàn thành chữ “${item.character}” chuẩn thứ tự nét!`);
                  onSpeak(item.character);
                } else {
                  setFeedback(`Đúng nét ${next}/${item.strokes.length}! Tiếp tục nét ${next + 1}.`);
                }
              } else {
                setFeedback(`Chưa khớp nét ${strokeIdx + 1} — hãy đặt ngón tay vào chấm tròn đỏ.`);
              }
            }
            return [];
          });
        },
      }),
    [item, strokeIdx, onSpeak]
  );

  const activeMedian = strokeIdx < item.medians.length ? item.medians[strokeIdx] : null;
  const polyStr = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <View style={[styles.box, { backgroundColor: dark ? '#1E1718' : '#FFFFFF' }]}>
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.charTitle, { color: dark ? '#FAF3F0' : '#1D1516' }]}>
            {item.character} · <Text style={styles.pinyin}>{item.pinyin}</Text>
          </Text>
          <Text style={{ color: dark ? '#CBBABC' : '#5C4B4D', fontSize: 13 }}>
            {item.meaningVi} · Bộ: {item.radical} ({item.strokeCount} nét)
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity style={styles.btnOutline} onPress={() => onSpeak(item.character)}>
            <Text style={styles.btnOutlineText}>Phát âm</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={() => {
              setStrokeIdx(0);
              setPoints([]);
              setFeedback(`Bắt đầu lại: viết nét 1/${item.strokes.length}.`);
            }}
          >
            <Text style={styles.btnPrimaryText}>Viết lại</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[styles.guide, { color: dark ? '#CBBABC' : '#5C4B4D' }]}>
        {item.strokeOrderGuideVi}
      </Text>

      <View style={styles.padWrap} {...panResponder.panHandlers}>
        <Svg width={PAD_SIZE} height={PAD_SIZE} viewBox="0 0 1024 1024">
          <Line x1="0" y1="512" x2="1024" y2="512" stroke="#D5C2C2" strokeWidth="4" strokeDasharray="16,12" />
          <Line x1="512" y1="0" x2="512" y2="1024" stroke="#D5C2C2" strokeWidth="4" strokeDasharray="16,12" />
          {item.strokes.map((d, i) => (
            <Path
              key={`g-${i}`}
              d={d}
              fill="none"
              stroke={dark ? '#3A2C2E' : '#EDE1DC'}
              strokeWidth="66"
              strokeLinecap="round"
            />
          ))}
          {item.strokes.slice(0, strokeIdx).map((d, i) => (
            <Path
              key={`d-${i}`}
              d={d}
              fill="none"
              stroke={dark ? '#FAF3F0' : '#1D1516'}
              strokeWidth="68"
              strokeLinecap="round"
            />
          ))}
          {activeMedian && (
            <Circle cx={activeMedian[0][0]} cy={activeMedian[0][1]} r="36" fill="#D91E1D" />
          )}
          {points.length > 1 && (
            <Polyline
              points={polyStr}
              fill="none"
              stroke="#D91E1D"
              strokeWidth="56"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </Svg>
      </View>

      <Text style={styles.feedbackText}>{feedback}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDE1DC',
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  charTitle: {
    fontSize: 28,
    fontWeight: '700',
  },
  pinyin: {
    color: '#D91E1D',
    fontSize: 18,
  },
  guide: {
    fontSize: 13,
    lineHeight: 19,
  },
  padWrap: {
    width: PAD_SIZE,
    height: PAD_SIZE,
    alignSelf: 'center',
    borderWidth: 2,
    borderColor: '#D91E1D',
    borderRadius: 16,
    overflow: 'hidden',
  },
  feedbackText: {
    textAlign: 'center',
    color: '#D91E1D',
    fontWeight: '700',
    fontSize: 13,
  },
  btnPrimary: {
    backgroundColor: '#D91E1D',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  btnOutline: {
    borderWidth: 1,
    borderColor: '#D91E1D',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnOutlineText: {
    color: '#D91E1D',
    fontWeight: '700',
    fontSize: 13,
  },
});
