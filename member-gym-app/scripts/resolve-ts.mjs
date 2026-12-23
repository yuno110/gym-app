import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// Metro처럼 확장자 없는 './result'와 SDK의 './sdk.gen.js'를 .ts 파일로 찾게 한다. Node로 시험할 때만 쓴다.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL && !context.parentURL.includes('node_modules')) {
      const base = new URL(specifier.replace(/\.js$/, ''), context.parentURL).href;
      for (const url of [`${base}.ts`, `${base}/index.ts`]) {
        if (existsSync(fileURLToPath(url))) return nextResolve(url, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
