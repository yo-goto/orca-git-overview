const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression']);

const isCallback = (fn) =>
  (fn.parent.type === 'CallExpression' || fn.parent.type === 'NewExpression') && fn.parent.arguments.includes(fn);

// The function whose parameter type has `node` as its outermost object type, if any.
const paramOwner = (node) => {
  let child = node;
  for (let n = node.parent; n; child = n, n = n.parent) {
    if (n.type === 'TSTypeLiteral') return;
    if (FUNCTIONS.has(n.type)) return n.params.includes(child) ? n : undefined;
  }
};

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Name the object types of function parameters with a type alias' },
  },
  create(context) {
    return {
      TSTypeLiteral(node) {
        const fn = paramOwner(node);
        if (fn === undefined || isCallback(fn)) return;
        context.report({
          node,
          message: 'Name this parameter type with a type alias. Why: ../.claude/rules/code-style.md',
        });
      },
    };
  },
};
