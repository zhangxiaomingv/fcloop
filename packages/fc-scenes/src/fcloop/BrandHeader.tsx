import React from 'react';
import {Img, staticFile, useCurrentFrame} from 'remotion';
import {T} from './theme.config';
import {enter, progress} from './anim';
import {HighlightText} from './HighlightText';

/**
 * BrandHeader — 顶部品牌 + 栏目标签 + 动态标题（约占画面 20%）
 * 左上：fcloop 品牌标 + 字标（小、持续在线，不抢内容）
 * 右上：栏目 / 分类
 * 下方：本段标题，关键词品牌橙；标题随段落动态切换
 */
export type BrandHeaderProps = {
  /** 右上角栏目 / 分类，如「AI 观察 · 自媒体」 */
  category?: string;
  /** 本段标题 */
  title?: string;
  /** 标题里需要高亮的关键词（1 个或多个） */
  hl?: string | string[];
  /** 第几段（第 0 段品牌行做一次淡入，其余段落保持静止不闪） */
  beatIndex?: number;
  /** 合规标识：meta.disclosure = {marketing, ai} */
  disclosure?: {marketing?: boolean; ai?: boolean};
};

/** 常驻合规小标签（含营销信息 / AI 生成），克制融入品牌行，不抢内容 */
export const DisclosureChip: React.FC<{disclosure?: {marketing?: boolean; ai?: boolean}; style?: React.CSSProperties}> = ({disclosure, style}) => {
  const C = T.color;
  const d = disclosure || {};
  const labels = [d.marketing ? '含营销信息' : null, d.ai ? 'AI 生成' : null].filter(Boolean) as string[];
  if (!labels.length) return null;
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 8, ...style}}>
      {labels.map((l) => (
        <span
          key={l}
          style={{
            fontFamily: T.font.sans,
            fontSize: 18,
            fontWeight: T.font.weight.semibold,
            lineHeight: 1.2,
            letterSpacing: '0.02em',
            color: C.muted,
            background: C.surface,
            border: '1px solid rgba(37,37,37,0.12)',
            borderRadius: 999,
            padding: '5px 12px',
            whiteSpace: 'nowrap',
          }}
        >
          {l}
        </span>
      ))}
    </div>
  );
};

export const BrandRow: React.FC<{category?: string; beatIndex?: number; disclosure?: {marketing?: boolean; ai?: boolean}}> = ({category, beatIndex = 1, disclosure}) => {
  const f = useCurrentFrame();
  const {brandRow, category: cat, safeX} = T.layout;
  const C = T.color;
  const rowStyle: React.CSSProperties = {
    position: 'absolute',
    left: safeX,
    right: safeX,
    top: brandRow.y,
    height: brandRow.h,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...(beatIndex === 0 ? enter(f, {start: 0, dur: T.motion.dur.brand, shift: T.motion.shift.small}) : null),
  };
  const hasDisc = Boolean(T.brand.showDisclosure && (disclosure?.marketing || disclosure?.ai));
  const hasCat = Boolean(category && T.brand.showCategory);
  return (
    <div style={rowStyle}>
      <div style={{display: 'flex', alignItems: 'center', gap: brandRow.gap}}>
        {T.brand.showLogo ? (
        <div
          style={{
            width: brandRow.logo,
            height: brandRow.logo,
            borderRadius: brandRow.logoRadius,
            overflow: 'hidden',
            flex: '0 0 auto',
          }}
        >
          {/* 品牌资产：fcloop 粉紫标，不重新着色 */}
          <Img src={staticFile(T.brand.logoFile)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
        </div>
        ) : null}
        <span
          style={{
            fontFamily: T.font.brand,
            fontSize: brandRow.wordmark,
            fontWeight: T.font.weight.heavy,
            letterSpacing: '-0.6px',
            lineHeight: 1,
            color: C.ink,
            paddingTop: 2,
          }}
        >
          {T.brand.name}
        </span>
      </div>
      {(hasCat || hasDisc) ? (
        <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
          {hasCat ? (
          <div style={{display: 'flex', alignItems: 'center', gap: cat.gap}}>
          <span
            style={{
              width: cat.dot,
              height: cat.dot,
              borderRadius: '50%',
              background: C.orange,
              display: 'inline-block',
              flex: '0 0 auto',
            }}
          />
          <span
            style={{
              fontFamily: T.font.sans,
              fontSize: cat.size,
              fontWeight: T.font.weight.semibold,
              letterSpacing: '0.02em',
              color: C.muted,
              whiteSpace: 'nowrap',
            }}
          >
            {category}
          </span>
          </div>
          ) : null}
          {T.brand.showDisclosure ? <DisclosureChip disclosure={disclosure} /> : null}
        </div>
      ) : null}
    </div>
  );
};

export const BrandHeader: React.FC<BrandHeaderProps> = ({category, title, hl, beatIndex = 0, disclosure}) => {
  const f = useCurrentFrame();
  const {title: tl, safeX} = T.layout;
  const C = T.color;
  const text = String(title ?? '');
  // 字数越多字号越小，保证 1–2 行排得下
  const len = text.replace(/\s+/g, '').length;
  const px = (T.size.title.find((s) => len <= s.max) || T.size.title[T.size.title.length - 1]).px;
  const p = progress(f, beatIndex === 0 ? 6 : 0, T.motion.dur.title);
  const y = (1 - p) * T.motion.shift.title;

  return (
    <>
      <BrandRow category={category} beatIndex={beatIndex} disclosure={disclosure} />
      {text ? (
        <div
          style={{
            position: 'absolute',
            left: safeX,
            top: tl.y,
            width: tl.w,
            fontFamily: T.font.sans,
            fontSize: px,
            fontWeight: T.font.weight.heavy,
            lineHeight: T.size.titleLineHeight,
            letterSpacing: '-0.01em',
            color: C.ink,
            opacity: p,
            transform: `translateY(${y.toFixed(2)}px)`,
            display: '-webkit-box',
            WebkitLineClamp: tl.maxLines,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          <HighlightText text={text} hl={hl} mode="color" />
        </div>
      ) : null}
    </>
  );
};
