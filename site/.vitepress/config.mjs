import { withMermaid } from 'vitepress-plugin-mermaid';
import { base, repo, groups } from '../navigation.mjs';
import { readFileSync } from 'node:fs';

// Show the @faehq/verify version: verify is the product (ADR 19).
const version = JSON.parse(readFileSync('../packages/verify/package.json')).version;
function locale(zh) {
  const prefix = zh ? '/zh-TW/' : '/';
  const link = slug => prefix + (slug === 'index' ? '' : slug);
  return {
    lang: zh ? 'zh-TW' : 'en-US', label: zh ? '繁體中文' : 'English', link: prefix,
    themeConfig: {
      nav: [
        { text: zh ? '遷移驗證' : 'Migration', link: link('migration') },
        { text: 'API', link: link('api') },
        { text: 'v' + version, link: 'https://github.com/CHC-Hugo/' + repo + '/blob/main/CHANGELOG.md' },
      ],
      sidebar: groups.map(([en, tw, items]) => ({
        text: zh ? tw : en,
        items: items.map(([slug, title, translation]) => ({ text: zh ? translation : title, link: link(slug) })),
      })),
      ...(zh && { outline: { label: '本頁內容' }, docFooter: { prev: '上一頁', next: '下一頁' },
        sidebarMenuLabel: '目錄', returnToTopLabel: '回到頂端', darkModeSwitchLabel: '深色模式' }),
    },
  };
}

export default withMermaid({
  base, srcDir: 'pages', title: 'FAE',
  description: 'Verify API contracts and application behavior across stacks',
  locales: { root: locale(false), 'zh-TW': locale(true) },
  themeConfig: {
    i18nRouting: true,
    socialLinks: [{ icon: 'github', link: 'https://github.com/CHC-Hugo/' + repo }],
    search: { provider: 'local', options: { locales: { 'zh-TW': { translations: {
      button: { buttonText: '搜尋文件', buttonAriaLabel: '搜尋文件' },
      modal: { noResultsText: '找不到結果', resetButtonTitle: '清除搜尋',
        footer: { selectText: '選取', navigateText: '切換', closeText: '關閉' } },
    } } } } },
  },
});
