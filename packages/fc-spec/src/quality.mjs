// 质量档位（quality_control.profile）：把原先写死在 buildV3Spec / qc 里的 SEO / 逐字口播等规则
// 收敛为可切换的配置。默认 seo：成片只讲原文，不追加任何原文之外的语句（CTA / AI 声明 / 关注引导都不进成片），
// AI 生成声明只放在发布文案（publish.description）等元数据里，仍是发布前阻断项。

export const DEFAULT_QUALITY_PROFILE = 'seo';

export const QUALITY_PROFILES = {
  seo: {
    id: 'seo',
    label: 'SEO 搜索流量（默认，只讲原文）',
    description: '逐字口播（全部画面文字以原文为准，不追加 CTA/声明句）+ 搜索词贯穿标题/首屏/高亮 + 收藏理由 + 组件多样性',
    verbatim: true,
    keyword: {required: true, inTitle: true, inFirstBeat: true, inEmphasis: true},
    save: {required: true},
    cta: {required: false, autoAppend: false, moveToEnd: false, requireFollow: false},
    diversity: true,
    publish: {keyword: true, ai: true},
    blocking: ['compliance', 'ai_disclosure'],
  },
  editorial: {
    id: 'editorial',
    label: '内容编辑（观点/叙事优先）',
    description: '不强制逐字口播、搜索词、收藏理由、收藏终卡；保留组件多样性；AI 声明只在发布文案，不进成片',
    verbatim: false,
    keyword: {required: false, inTitle: false, inFirstBeat: false, inEmphasis: false},
    save: {required: false},
    cta: {required: false, autoAppend: false, moveToEnd: false, requireFollow: false},
    diversity: true,
    publish: {keyword: false, ai: true},
    blocking: ['compliance', 'ai_disclosure'],
  },
  minimal: {
    id: 'minimal',
    label: '最小约束（实验/自由表达）',
    description: '只保留协议校验与合规；不限制逐字、SEO、CTA、组件多样性；AI 声明只在发布文案，不进成片',
    verbatim: false,
    keyword: {required: false, inTitle: false, inFirstBeat: false, inEmphasis: false},
    save: {required: false},
    cta: {required: false, autoAppend: false, moveToEnd: false, requireFollow: false},
    diversity: false,
    publish: {keyword: false, ai: true},
    blocking: ['compliance', 'ai_disclosure'],
  },
};

export const QUALITY_PROFILE_IDS = Object.keys(QUALITY_PROFILES);

/** 规范化并校验档位名；未知档位抛错（列出可选值） */
export function normalizeQualityProfile(p) {
  const id = String(p ?? '').trim() || DEFAULT_QUALITY_PROFILE;
  const prof = QUALITY_PROFILES[id];
  if (!prof) throw new Error(`未知 quality profile "${id}"，可选: ${QUALITY_PROFILE_IDS.join(', ')}`);
  return prof;
}

/** 从 spec（或 defaults 对象）解析档位；缺省返回 seo，未知值抛错 */
export function resolveQualityProfile(specOrDefaults) {
  const p = specOrDefaults?.quality_control?.profile ?? specOrDefaults?.profile ?? DEFAULT_QUALITY_PROFILE;
  return normalizeQualityProfile(p);
}
