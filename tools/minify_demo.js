#!/usr/bin/env node
/* Strip comments from and minify the panel code in demo/index.html, so the demo is hard to read or reuse.
   Run after tools/make_demo.py:   npm i terser && node tools/minify_demo.js [file] [--keep-names]                             */
const fs = require('fs'), path = require('path'), { minify } = require('terser');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'demo', 'index.html');
const top = !process.argv.includes('--keep-names');   // the phone remote keeps its top-level names
(async () => {
  let html = fs.readFileSync(file, 'utf8');
  const re = /<script>([\s\S]*?)<\/script>/g;
  const blocks = [...html.matchAll(re)];
  if (blocks.length !== 1) throw new Error('expected one inline script, found ' + blocks.length);
  const out = await minify(blocks[0][1], {
    compress: { passes: 2 }, mangle: { toplevel: top }, toplevel: top,
    format: { comments: false, preamble: '/* (c) Ben Jones Productions. All rights reserved. Not licensed for copying, reuse or redistribution. */' },
  });
  html = html.replace(blocks[0][0], () => '<script>' + out.code.replace(/<\/script/g, '<\\/script') + '</script>');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (m, a, css, z) => a + css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '') + z);
  fs.writeFileSync(file, html);
  console.log('minified script', blocks[0][1].length, '->', out.code.length);
})();
