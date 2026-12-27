import React from 'react';
import {AbsoluteFill, staticFile, useCurrentFrame} from 'remotion';
import {getTheme} from './themes/index';
import {fcloopCoverColors} from './themes/fcloop';

/** 通用封面 1080×1920：深底左对齐大字，单一青色强调（meta.cover 驱动） */
export const FcCover: React.FC<{data?: any}> = ({data}) => {
  useCurrentFrame();
  const meta = data?.meta || {};
  const {C: baseC, FONT, TITLE_FONT} = getTheme(meta.theme);
  // fcloop 品牌色系统：封面跟随 meta.brandKit 换色；缺省保持默认
  const C = meta.theme === 'fcloop' && meta.brandKit ? fcloopCoverColors(meta.brandKit) : baseC;
  const cover = meta.cover || {};
  const brand = meta.brand || {};
  const brandName = brand.name === undefined ? 'fcloop' : brand.name;
  const lines: any[] = cover.lines?.length ? cover.lines : [{text: cover.title || meta.title || '标题', size: 150}];
  const isH = (data?.width || 1080) > (data?.height || 1920);
  // fcloop：关键词用橙色块强调即可，不再叠加斜线（保持干净）
  const isFcloop = meta.theme === 'fcloop';
  // 2026-12-27：fcloop 封面不放 FC logo 图，只留字标；meta.brand.showLogo 可覆盖
  const showLogo = brand.showLogo === undefined ? !isFcloop : brand.showLogo !== false;
  const pad = isH ? '118px 140px' : '275px 90px 275px';
  return (
    <AbsoluteFill style={{background: C.bg, fontFamily: FONT, color: C.ink, overflow: 'hidden'}}>
      <AbsoluteFill style={{backgroundImage: C.glow}} />
      <AbsoluteFill style={{padding: pad, display: 'flex', flexDirection: 'column', boxSizing: 'border-box'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 20}}>
          {brandName !== '' && (
            <>
              {showLogo && <img src={staticFile('fc-mark.png')} style={{width: 72, height: 72, borderRadius: 18, display: 'block'}} />}
              <span style={{fontFamily: TITLE_FONT, fontWeight: 900, fontSize: 50, color: C.ink, letterSpacing: '.01em'}}>{brandName}</span>
            </>
          )}
          <div style={{marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10}}>
            {!isFcloop && [meta.disclosure?.marketing && '含营销信息', meta.disclosure?.ai && 'AI 生成'].filter(Boolean).map((l) => (
              <span
                key={String(l)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontFamily: FONT,
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: 1.2,
                  color: C.barText,
                  background: C.panel,
                  border: `1.5px solid ${C.line}`,
                  borderRadius: 999,
                  padding: '8px 20px',
                  letterSpacing: '.03em',
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{width: 10, height: 10, borderRadius: 99, background: C.yellow, flex: 'none'}} />
                {l}
              </span>
            ))}
          </div>
        </div>

        <div style={{marginTop: isH ? 96 : 140}}>
          {lines.map((l, i) => {
            const size = l.size ?? (i === lines.length - 1 ? 118 : 150);
            const isLast = i === lines.length - 1;
            const hl = l.hl;
            const hasHl = hl && l.text.includes(hl);
            const text = l.text;
            return (
              <div
                key={i}
                style={{
                  fontFamily: TITLE_FONT,
                  fontWeight: 900,
                  fontSize: size,
                  lineHeight: 1.12,
                  letterSpacing: '-.01em',
                  marginTop: i === 0 ? 0 : 10,
                  ...(isLast && hasHl ? {position: 'relative', alignSelf: 'flex-start', width: 'fit-content'} : {}),
                }}
              >
                {hasHl ? (
                  <>
                    {text.split(hl)[0]}
                    <span style={{display: 'inline-block', background: C.yellow, color: C.onAccent, padding: '0 .05em', borderRadius: 18, lineHeight: 1.08}}>{hl}</span>
                    {text.split(hl).slice(1).join(hl)}
                    {isLast && !isFcloop && (
                      <span style={{position: 'absolute', left: '-3%', right: '-4%', top: '76%', height: 14, background: C.red, borderRadius: 8, transform: 'rotate(-2deg)', boxShadow: `0 0 24px ${C.glowShadow}`}} />
                    )}
                  </>
                ) : (
                  text
                )}
              </div>
            );
          })}
        </div>

        <div style={{flex: 1}} />

        <div>
          {(cover.footerA || cover.footerB) && (
            <div style={{fontSize: isH ? 42 : 46, fontWeight: 800, color: C.inkSoft, letterSpacing: '.02em'}}>
              {cover.footerA} {cover.footerB && <span style={{color: C.yellow, fontWeight: 900}}>{cover.footerB}</span>}
            </div>
          )}
          {cover.footerSub && <div style={{fontSize: isH ? 30 : 32, fontWeight: 800, color: C.dim, marginTop: isH ? 16 : 22, letterSpacing: '.04em'}}>{cover.footerSub}</div>}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
