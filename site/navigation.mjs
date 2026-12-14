export const repo = 'Fullstack-agnostic-data-ecosystem';
export const base = '/' + repo + '/';
export const groups = [
  ['Start here', '從這裡開始', [
    ['index', 'Quick start', '快速開始'],
    ['architecture', 'Concepts and architecture', '核心概念與架構'],
    ['entities', 'Declare an entity', '宣告資料模型'],
  ]],
  ['Verify a migration', '驗證遷移', [
    ['migration', 'Compare applications', '比對新舊系統'],
    ['spec', 'Behavior specification v1', '行為規格 v1'],
    ['results', 'Migration study and dataset', '遷移實驗與相容性資料'],
    ['agents', 'AI agents and MCP', 'AI 助理與 MCP'],
  ]],
  ['Integrate', '整合指南', [
    ['frontend', 'Frontend frameworks', '前端框架'],
    ['backend', 'Backend services', '後端服務'],
    ['storage', 'Databases', '資料庫'],
  ]],
  ['Reference', '技術參考', [
    ['cli', 'CLI commands', '命令列工具'],
    ['errors', 'Diagnostic codes', '錯誤代碼'],
    ['api', 'TypeScript API', 'TypeScript API'],
    ['development', 'Performance and contributions', '效能與貢獻指南'],
  ]],
];
export const pages = groups.flatMap(([, , items]) => items);
