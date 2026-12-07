const {readFileSync,writeFileSync,existsSync,statSync}=require('node:fs');
const {resolve,extname}=require('node:path');

// 两种构建产物，都从 scripts/shell.txt + js/ + css/ + assets/ 生成，不读取已打包的文件：
//   node scripts/package.cjs            → index.html：引用 css/、js/、assets/ 的外链版（默认，入口只有几十 KB）
//   node scripts/package.cjs --single  → index.single.html：CSS / JS / 贴图全部内联的单文件版（约 30 MB）
const single=process.argv.includes('--single');
const root=resolve(__dirname,'..');
const read=path=>readFileSync(resolve(root,path),'utf8');
let html=read('scripts/shell.txt');
// 地形烘焙 Worker 的源码必须内联在入口里：file:// 下无法直接按路径加载 Worker 脚本。
const bakeSource=['js/pixel.js','js/props.js','js/terrain.js','js/architecture.js','scripts/bake-world.js']
  .map(read).join('\n');
html=html.replace('</head>',()=>`<script type="text/plain" id="world-bake-source">
'use strict';
const Sky={};
${bakeSource.replace(/<\/script/gi,'<\\/script')}
</script>
</head>`);

const releases=['1.1.1','1.1','1.0'].map(version=>({version,notes:read(`changelog/v${version}.txt`).trim()}));
html=html.replace('</head>',()=>`<script type="application/json" id="release-notes">${JSON.stringify(releases).replace(/</g,'\\u003c')}</script>
</head>`);

const mb=bytes=>(bytes/1048576).toFixed(2)+' MB';

if (!single) {
  // 外链版：入口只保留外壳，逐个核对它引用的脚本、样式都在磁盘上。
  for (const [,ref] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    if (/^[a-z][\w+.-]*:/i.test(ref)) continue;             // data: 等自带内容的链接
    if (!existsSync(resolve(root,ref))) throw new Error('入口引用的文件不存在：'+ref);
  }
  const out=resolve(root,'index.html');
  writeFileSync(out,html);
  console.log(`已生成外链版入口 index.html（${mb(statSync(out).size)}），CSS / JS / 贴图分别位于 css/、js/、assets/`);
} else {
  html=html.replace(/<link rel="stylesheet" href="([^"]+)">/,(_,path)=>`<style>\n${read(path)}\n</style>`);
  html=html.replace(/<script src="([^"]+)" defer><\/script>/g,(_,path)=>
    `<script>\n${read(path).replace(/<\/script/gi,'<\\/script')}\n</script>`);
  if (/\b(?:src|href)="(?:js\/|css\/)/.test(html)) throw new Error('Package references a source file');

  // Embed the local images referenced by the game, including sprites in subfolders.
  const MIME={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml'};
  const embedded=new Map();
  html=html.replace(/(['"])(assets\/[\w./-]+)\1/g,(match,quote,ref)=>{
    const path=resolve(root,ref);
    const mime=MIME[extname(path).toLowerCase()];
    const assetRoot=resolve(root,'assets').replace(/\\/g,'/');
    if (!mime || !path.replace(/\\/g,'/').startsWith(assetRoot+'/') || !existsSync(path)) return match;
    if (!embedded.has(ref)) {
      embedded.set(ref,`data:${mime};base64,${readFileSync(path).toString('base64')}`);
    }
    return quote+embedded.get(ref)+quote;
  });
  // Missing optional skins should not request local files in the standalone edition.
  html=html.replace(/file:\s*'assets\/[^']+'/g,'file: null');
  const out=resolve(root,'index.single.html');
  writeFileSync(out,html);
  console.log(`内联贴图 ${embedded.size} 张；已生成单文件版 index.single.html（${mb(statSync(out).size)}）`);
}
