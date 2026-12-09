// Builds the iPad frame page into dist/frame/: one ES5 script + html + css.
// TypeScript type-checks against ES5 libs, then each module is transpiled to ES5/CommonJS
// and wrapped in a tiny module loader (no bundler emits clean ES5 any more).
import ts from 'typescript';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'frame', 'src');
// --out <dir>: build somewhere else (the iPad app bundles the frame from ipad/Resources/www).
const outArg = process.argv.indexOf('--out');
const outDir = outArg > 0 ? resolve(process.argv[outArg + 1]) : join(root, 'dist', 'frame');

// 1. Type-check (fails the build on errors, including use of non-ES5 APIs).
const cfgPath = join(root, 'tsconfig.frame.json');
const cfg = ts.getParsedCommandLineOfConfigFile(cfgPath, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const diags = ts.getPreEmitDiagnostics(program);
if (diags.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diags, { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }));
  process.exit(1);
}

// 2. Transpile each module and wrap.
const modules = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));
let out = '(function () {\n"use strict";\nvar defs = {}, cache = {};\n' +
  'function req(name) { name = name.replace(/^\\.\\//, "").replace(/\\.js$/, ""); if (cache[name]) return cache[name].exports; var m = cache[name] = { exports: {} }; defs[name](m, m.exports, req); return m.exports; }\n';
for (const f of modules) {
  const name = basename(f, '.ts');
  const { outputText } = ts.transpileModule(readFileSync(join(srcDir, f), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.CommonJS, removeComments: true },
    fileName: f,
  });
  out += `defs[${JSON.stringify(name)}] = function (module, exports, require) {\n${outputText}\n};\n`;
}
out += 'req("main");\n})();\n';

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'frame.js'), out);
copyFileSync(join(root, 'frame', 'index.html'), join(outDir, 'index.html'));
copyFileSync(join(root, 'frame', 'frame.css'), join(outDir, 'frame.css'));
console.log(`frame built → ${outDir} (${modules.length} modules, ${out.length} bytes)`);
