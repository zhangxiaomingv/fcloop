import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {T, alpha} from './theme.config';
import {enter, progress} from './anim';
import {DisclosureChip} from './BrandHeader';

/**
 * BrandOutro — 片尾品牌收束画面
 * 米色留白 + fcloop 字标 + 固定片尾文案「关注我，教你搭建一套自己的自媒体系统。」
 * + 品牌口号「让内容持续生产。」
 * 只做一次克制的淡入 / 轻微上移，不做弹跳、不闪烁；不放购买链接 / 二维码。
 */
export const BrandOutro: React.FC<{disclosure?: {marketing?: boolean; ai?: boolean}}> = ({disclosure}) => {
  const f = useCurrentFrame();
  const C = T.color;
  const M = T.motion;
  const O = T.size.outro;
  const logoP = progress(f, 0, M.dur.outroLogo);
  const logoScale = 0.9 + 0.1 * logoP;
  const lineP = progress(f, 8, M.dur.outroText);
  const sloganSt = enter(f, {start: 12, dur: M.dur.outroText, shift: 18});
  const ctaSt = enter(f, {start: 16, dur: M.dur.outroText, shift: 18});
  const subSt = enter(f, {start: 20, dur: M.dur.outroText, shift: 12});
  // 固定片尾文案：按「，」拆成引导语 + 正文两行展示
  const ctaParts = T.brand.outroCta.split('，');
  const ctaLead = ctaParts.length > 1 ? `${ctaParts[0]}，` : T.brand.outroCta;
  const ctaRest = ctaParts.length > 1 ? ctaParts.slice(1).join('，') : '';
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(820px 620px at 78% 8%, ${alpha(C.sand, 0.55)}, transparent 62%), ${C.beige}`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: T.font.sans,
      }}
    >
      {/* 品牌标：粉紫渐变资产，保持原色不改动（showLogo=false 时不显示） */}
      {T.brand.showLogo ? (
      <div
        style={{
          width: O.logo,
          height: O.logo,
          borderRadius: 34,
          overflow: 'hidden',
          opacity: logoP,
          transform: `scale(${logoScale.toFixed(4)})`,
          boxShadow: `0 20px 46px ${alpha(C.ink, 0.12)}`,
        }}
      >
        <Img src={staticFile(T.brand.logoFile)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
      </div>
      ) : null}
      <div
        style={{
          marginTop: T.brand.showLogo ? 34 : 0,
          fontFamily: T.font.brand,
          fontSize: O.wordmark,
          fontWeight: T.font.weight.heavy,
          letterSpacing: '-1.6px',
          lineHeight: 1,
          color: C.ink,
          ...enter(f, {start: 4, dur: M.dur.outroText, shift: 20}),
        }}
      >
        {T.brand.name}
      </div>
      <div
        style={{
          marginTop: 30,
          width: 72 * lineP,
          height: 5,
          borderRadius: 3,
          background: C.orange,
          opacity: lineP,
        }}
      />
      {/* 固定片尾文案（主行）：关注我，教你搭建一套自己的自媒体系统。 */}
      <div
        style={{
          marginTop: 34,
          textAlign: 'center',
          ...ctaSt,
        }}
      >
        <div
          style={{
            fontSize: O.ctaLead,
            fontWeight: T.font.weight.heavy,
            color: C.orangeText,
            lineHeight: 1.15,
            letterSpacing: '0.02em',
          }}
        >
          {ctaLead}
        </div>
        {ctaRest ? (
          <div
            style={{
              marginTop: 14,
              fontSize: O.cta,
              fontWeight: T.font.weight.bold,
              color: C.ink,
              lineHeight: 1.3,
              letterSpacing: '0.01em',
            }}
          >
            {ctaRest}
          </div>
        ) : null}
      </div>
      <div
        style={{
          marginTop: 44,
          fontSize: O.slogan,
          fontWeight: T.font.weight.semibold,
          letterSpacing: '0.04em',
          color: C.inkSoft,
          lineHeight: 1.3,
          ...sloganSt,
        }}
      >
        {T.brand.slogan}
      </div>
      <div
        style={{
          marginTop: 12,
          fontSize: O.sub,
          fontWeight: T.font.weight.medium,
          letterSpacing: '0.08em',
          color: C.muted,
          ...subSt,
        }}
      >
        {T.brand.descriptor}
      </div>
      {T.brand.showDisclosure ? (
        <DisclosureChip disclosure={disclosure} style={{position: 'absolute', bottom: 120, left: 0, right: 0, justifyContent: 'center'}} />
      ) : null}
    </AbsoluteFill>
  );
};
