const path = require('node:path');
const { Linter } = require('eslint');
const { createFeatureColorRule } = require('../lint/featureColorLiterals');

const root = path.resolve(__dirname, '..');
const feature = 'src/features/example/Example.tsx';

function lint(source, baseline = {}, file = feature) {
  const linter = new Linter();
  linter.defineRule(
    'feature-color-literals',
    createFeatureColorRule(root, baseline),
  );
  return linter.verify(
    source,
    {
      parserOptions: { ecmaVersion: 2022, ecmaFeatures: { jsx: true } },
      rules: { 'feature-color-literals': 'error' },
    },
    path.join(root, file),
  );
}

test('counts equivalent legacy colors per file', () => {
  const baseline = { [feature]: { '#abcdef': 1, 'rgba(1,2,3,.5)': 1 } };
  const source =
    'const style = { color: "#ABCDEF", tint: `rgba(1, 2, 3, .5)` };';

  expect(lint(source, baseline)).toEqual([]);
  expect(lint(source, baseline, 'src/features/example/Other.tsx')).toEqual([
    expect.objectContaining({ messageId: 'colorLiteral' }),
    expect.objectContaining({ messageId: 'colorLiteral' }),
  ]);
});

test('reports an extra occurrence of a legacy color at the added use', () => {
  const baseline = { [feature]: { '#abc': 1 } };
  const source = 'const old = "#ABC";\nconst extra = `#abc`;';

  expect(lint(source, baseline)).toEqual([
    expect.objectContaining({ messageId: 'colorLiteral', line: 2 }),
  ]);
});

test('rejects new JSX and template colors and leaves other strings and numbers alone', () => {
  const source = [
    'const icon = <Icon fill="#abcd" />;',
    'const tint = `rgba(1, 2, 3, ${opacity})`;',
    'const accent = "#12345678";',
    'const anchor = "#friends";',
    'const numericValue = 0xff;',
  ].join('\n');

  expect(lint(source).map(({ messageId, line }) => [messageId, line])).toEqual([
    ['colorLiteral', 1],
    ['colorLiteral', 2],
    ['colorLiteral', 3],
  ]);
});

test('requires lowering the baseline after a legacy use is removed', () => {
  const source = 'const old = "#abc";\nconst moved = colors.surface;';

  expect(lint(source, { [feature]: { '#abc': 2 } })).toEqual([
    expect.objectContaining({
      messageId: 'staleBaseline',
      message: 'Update the color baseline for #abc from 2 to 1 in this file.',
    }),
  ]);
  expect(lint(source, { [feature]: { '#abc': 1 } })).toEqual([]);
});
