import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateWebEnvironment } from '../apps/web/lib/staging-config.ts';

// Render assigns this URL; reviewers never have to copy or type it.
if (!process.env.NEXT_PUBLIC_SITE_URL && process.env.RENDER_EXTERNAL_URL) process.env.NEXT_PUBLIC_SITE_URL = process.env.RENDER_EXTERNAL_URL;
const command = process.argv[2];
try {
  validateWebEnvironment(process.env);
  if (!['build', 'start', 'check'].includes(command)) throw new Error('RENDER_WEB_COMMAND');
  if (command === 'start' && (!/^\d+$/.test(process.env.PORT || '10000') || Number(process.env.PORT || 10000) < 1 || Number(process.env.PORT || 10000) > 65535)) throw new Error('PORT');
} catch (error) {
  const name = error.message.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] || 'the required settings';
  console.error(`Set ${name} correctly in Render > toolkit-web > Environment, then redeploy.`);
  process.exit(1);
}
if (command === 'check') {
  console.log('Web startup configuration: OK');
} else {
  const args = command === 'build' ? ['build', '--webpack'] : ['start', '--hostname', '0.0.0.0', '--port', process.env.PORT || '10000'];
  const child = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), ...args], {
    cwd: fileURLToPath(new URL('../apps/web', import.meta.url)), env: process.env, stdio: 'inherit', windowsHide: true,
  });
  child.on('error', () => { console.error('Run the build again in Render > toolkit-web > Manual Deploy.'); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  process.on('SIGINT', () => child.kill('SIGINT'));
}
