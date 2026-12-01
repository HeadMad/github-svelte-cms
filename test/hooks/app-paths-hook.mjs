// Node resolve-hook: подменяет виртуальный модуль SvelteKit `$app/paths` заглушкой,
// чтобы модули библиотеки (loader.js, actions.js) можно было загрузить в обычном Node.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '$app/paths') {
    return {
      url: new URL('./app-paths-stub.mjs', import.meta.url).href,
      shortCircuit: true,
      format: 'module'
    };
  }
  return nextResolve(specifier, context);
}
