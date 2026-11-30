// Проверка клиента на живом GitHub API без прав записи:
// публичный репозиторий, только чтение.
import { GitHubClient, GitHubError } from '../src/lib/git-cms/github.js';

const client = new GitHubClient({ token: '', owner: 'sveltejs', repo: 'kit', branch: 'main' });

let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
};

try {
  const session = await client.getSession();
  check('getSession: репозиторий', session.repo.fullName === 'sveltejs/kit', session.repo.fullName);
  check('getSession: без токена роль none', session.role === 'none', session.role);

  const file = await client.getTextFile('package.json');
  const pkg = JSON.parse(file.text);
  check('getTextFile: JSON разобран', typeof pkg.name === 'string', pkg.name);
  check('getTextFile: sha есть', /^[0-9a-f]{40}$/.test(file.sha), file.sha.slice(0, 8));

  const missing = await client.getTextFile('this-file-does-not-exist-xyz.json');
  check('getTextFile: 404 → null', missing === null);

  const dir = await client.listDir('src');
  check('listDir: возвращает массив', Array.isArray(dir) && dir.length > 0, `${dir.length} элементов`);

  try {
    await client.commitFiles([{ path: 'x.json', content: '{}' }], 'test');
    check('запись без токена должна падать', false);
  } catch (e) {
    check('запись без токена → GitHubError', e instanceof GitHubError, `${e.status}`);
  }
} catch (e) {
  failed++;
  console.log('FAIL исключение:', e?.message);
}

console.log(failed === 0 ? '\nAPI-ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
