import React from 'react';
import {interpolate} from 'remotion';

export const propsSchema = {
  "type": "object",
  "required": ["title", "value"],
  "additionalProperties": false,
  "properties": {
    "title": {"type": "string", "maxLength": 24},
    "value": {"type": "number"},
    "unit": {"type": "string", "maxLength": 8}
  }
};

export const defaults = {title: '', value: 0, unit: ''};

// 组件契约：{p, t, dur, box, beat, data}
export default function GenExample({p, t, dur, box}: {p: any; t: number; dur: number; box: {w: number; h: number}; beat: any; data: any}) {
  const k = interpolate(t, [0, Math.max(1, Math.min(dur, 18))], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: k, transform: `translateY(${(1 - k) * 24}px)`}}>
      <div style={{fontSize: Math.round(box.w * 0.06), opacity: 0.75}}>{p.title}</div>
      <div style={{fontSize: Math.round(box.w * 0.18), fontWeight: 800, lineHeight: 1.05}}>
        {p.value}{p.unit || ''}
      </div>
    </div>
  );
}
