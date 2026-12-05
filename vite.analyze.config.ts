import base from './vite.config';
import { mergeConfig } from 'vite';
export default mergeConfig(base, { plugins: [{ name: 'an', generateBundle(_: any, b: any) {
  for (const [n, c] of Object.entries<any>(b)) if (c.type === 'chunk') {
    const sizes: Record<string, number> = {};
    for (const [id, m] of Object.entries<any>(c.modules)) { const k = id.includes('node_modules') ? id.split('node_modules/').pop()!.split('/').slice(0, id.split('node_modules/').pop()!.startsWith('@') ? 2 : 1).join('/') : id.replace(process.cwd() + '/', ''); sizes[k] = (sizes[k] || 0) + m.renderedLength; }
    console.log('\n== ' + n, c.code.length);
    for (const [k, v] of Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('  ', v, k);
  }
} }] });
