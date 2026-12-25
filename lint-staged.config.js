export default {
  '*.{js,mjs,cjs,ts,mts,cts,vue}': ['eslint --fix', 'prettier --write'],
  '*.{json,md,css,html,yml,yaml}': 'prettier --write',
}
