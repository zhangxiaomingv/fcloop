// 主题注册表：静态取主题（FcCover 等单次渲染场景用）
import * as dark from './dark';
import * as paper from './paper';
import * as violet from './violet';
import * as gold from './gold';
import * as blue from './blue';

export const THEMES: Record<string, any> = {dark, paper, violet, gold, blue};
export const THEME_NAMES = Object.keys(THEMES);

export function getTheme(name?: string): any {
  return (name && THEMES[name]) || dark;
}
