// 线上功能配置：
//  - 同源部署（cj2024.shuan.uk 或本地 node server/server.mjs）默认留空 '' 走当前域名
//  - GitHub Pages (*.github.io) 或静态预览域名访问时，自动跨域直连线上联机服务器 cj2024.shuan.uk
const _host = typeof window !== 'undefined' && window.location ? window.location.hostname : '';
const _isStaticPages = /\.(github\.io|githack\.com|pages\.dev)$/i.test(_host);

window.GAME_CONFIG = {
  serverUrl: _isStaticPages ? ['https:', '', 'cj2024.shuan.uk'].join('/') : '',
};
