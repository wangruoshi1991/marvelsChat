const path = require('node:path');

const hexColor = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const rgbaColor = /^rgba\([\s\S]*\)$/;

function visitColorLiterals(visit) {
  function inspect(node, value) {
    const color = value.trim().toLowerCase();
    if (hexColor.test(color)) {
      visit(node, color);
    } else if (rgbaColor.test(color)) {
      visit(node, color.replace(/\s+/g, ' ').replace(/\s*([(),/])\s*/g, '$1'));
    }
  }

  return {
    Literal(node) {
      if (typeof node.value === 'string') inspect(node, node.value);
    },
    TemplateLiteral(node) {
      const value = node.quasis
        .map(part => part.value.cooked ?? part.value.raw)
        .join('${…}');
      inspect(node, value);
    },
  };
}

function createFeatureColorRule(projectRoot, baseline) {
  return {
    meta: {
      type: 'suggestion',
      schema: [],
      messages: {
        colorLiteral: 'Use a shared color token in place of {{color}}.',
        staleBaseline:
          'Update the color baseline for {{color}} from {{allowed}} to {{actual}} in this file.',
      },
    },
    create(context) {
      const file = path
        .relative(projectRoot, context.getPhysicalFilename())
        .split(path.sep)
        .join('/');
      const allowedCounts = baseline[file] ?? {};
      const counts = new Map();

      return {
        ...visitColorLiterals((node, color) => {
          const count = (counts.get(color) ?? 0) + 1;
          counts.set(color, count);
          if (count > (allowedCounts[color] ?? 0)) {
            context.report({
              node,
              messageId: 'colorLiteral',
              data: { color },
            });
          }
        }),
        'Program:exit'(node) {
          for (const [color, allowed] of Object.entries(allowedCounts)) {
            const actual = counts.get(color) ?? 0;
            if (actual < allowed) {
              context.report({
                node,
                messageId: 'staleBaseline',
                data: { color, allowed, actual },
              });
            }
          }
        },
      };
    },
  };
}

module.exports = { createFeatureColorRule };
