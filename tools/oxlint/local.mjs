import multilineUnion from './multiline-union.mjs';
import noInlineParamType from './no-inline-param-type.mjs';

export default {
  meta: { name: 'local' },
  rules: { 'multiline-union': multilineUnion, 'no-inline-param-type': noInlineParamType },
};
