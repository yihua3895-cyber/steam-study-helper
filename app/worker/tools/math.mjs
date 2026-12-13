import { all, create } from 'mathjs';

const math = create(all, {});

function toFiniteNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (val && typeof val === 'object' && typeof val.re === 'number' && typeof val.im === 'number') {
    if (Math.abs(val.im) < 1e-12 && Number.isFinite(val.re)) return val.re;
    return null;
  }
  return null;
}

function cleanScope(scope) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return {};
  const out = {};
  for (const [k, v] of Object.entries(scope)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export function compileMathExpr(expr) {
  if (typeof expr !== 'string' || !expr.trim()) throw new Error('表达式不能为空');
  return math.compile(expr.trim());
}

export function evaluate({ expr, scope = {} }) {
  const compiled = compileMathExpr(expr);
  const raw = compiled.evaluate(cleanScope(scope));
  const num = toFiniteNumber(raw);
  return {
    value: num !== null ? num : String(raw),
    finite: num !== null,
  };
}

export function checkRoots({ expr, variable = 'x', candidates = [], scope = {} }) {
  if (typeof expr !== 'string' || !expr.trim()) throw new Error('expr 不能为空');
  const eqParts = expr.split('=');
  const residualExpr =
    eqParts.length === 2 ? `(${eqParts[0].trim()}) - (${eqParts[1].trim()})` : expr.trim();
  const compiled = compileMathExpr(residualExpr);
  const baseScope = cleanScope(scope);
  const list = Array.isArray(candidates) ? candidates : [candidates];

  const results = list.map((candidate) => {
    const val = Number(candidate);
    if (!Number.isFinite(val)) {
      return { candidate, residual: null, defined: false, ok: false };
    }
    try {
      const raw = compiled.evaluate({ ...baseScope, [variable]: val });
      const residual = toFiniteNumber(raw);
      if (residual === null) return { candidate: val, residual: null, defined: false, ok: false };
      return {
        candidate: val,
        residual,
        defined: true,
        ok: Math.abs(residual) < 1e-6,
      };
    } catch {
      return { candidate: val, residual: null, defined: false, ok: false };
    }
  });
  return { results };
}

export function sampleFunction({ expr, variable = 'x', xs = [], scope = {} }) {
  const compiled = compileMathExpr(expr);
  const baseScope = cleanScope(scope);
  const list = Array.isArray(xs) ? xs.slice(0, 100) : [];
  const samples = list.map((x) => {
    const xv = Number(x);
    if (!Number.isFinite(xv)) return { x, y: null, finite: false };
    try {
      const y = toFiniteNumber(compiled.evaluate({ ...baseScope, [variable]: xv }));
      return { x: xv, y, finite: y !== null };
    } catch {
      return { x: xv, y: null, finite: false };
    }
  });
  return { samples };
}

export function checkDomain({ expr, variable = 'x', points = [], scope = {} }) {
  const compiled = compileMathExpr(expr);
  const baseScope = cleanScope(scope);
  const list = Array.isArray(points) ? points.slice(0, 50) : [];
  const results = list.map((p) => {
    const pv = Number(p);
    if (!Number.isFinite(pv)) return { value: p, defined: false, result: null };
    try {
      const raw = compiled.evaluate({ ...baseScope, [variable]: pv });
      const num = toFiniteNumber(raw);
      return { value: pv, defined: num !== null, result: num };
    } catch {
      return { value: pv, defined: false, result: null };
    }
  });
  return { results };
}

export const MATH_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'evaluate',
      description:
        '计算数学表达式的数值。注意：expr 必须使用 mathjs 语法（如 x^2, sqrt(x), abs(x), sin(x), log(x)），不要使用 LaTeX 语法。',
      parameters: {
        type: 'object',
        properties: {
          expr: { type: 'string', description: 'mathjs 表达式，例如 "(2*k + 1)^2 - 4*k*(k+1)"' },
          scope: {
            type: 'object',
            additionalProperties: { type: 'number' },
            description: '变量赋值字典，例如 {"k": -0.5}',
          },
        },
        required: ['expr'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_roots',
      description:
        '代入候选根验算方程是否成立（计算残差）。expr 可以是 "lhs - rhs" 或 "lhs = rhs"，必须使用 mathjs 语法，不要使用 LaTeX。',
      parameters: {
        type: 'object',
        properties: {
          expr: { type: 'string', description: '方程或残差表达式（mathjs 语法），例如 "k*x^2 + x - (k + 1)"' },
          variable: { type: 'string', description: '未知数名称，默认 "x"' },
          candidates: { type: 'array', items: { type: 'number' }, description: '待检验的候选数值列表' },
          scope: {
            type: 'object',
            additionalProperties: { type: 'number' },
            description: '其他参数赋值，例如 {"k": -0.5}',
          },
        },
        required: ['expr', 'candidates'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'sample_function',
      description: '在给定点集上采样函数值，用于核对单调性、极值点、交点。expr 必须使用 mathjs 语法，不要使用 LaTeX。',
      parameters: {
        type: 'object',
        properties: {
          expr: { type: 'string', description: '函数表达式（mathjs 语法），例如 "(k+1)/x"' },
          variable: { type: 'string', description: '自变量名称，默认 "x"' },
          xs: { type: 'array', items: { type: 'number' }, description: '采样点列表' },
          scope: { type: 'object', additionalProperties: { type: 'number' } },
        },
        required: ['expr', 'xs'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_domain',
      description: '检验表达式在指定点是否有实数定义（用于排查分母为 0、负数开偶次方、对数非正等增根与边界）。必须使用 mathjs 语法，不要使用 LaTeX。',
      parameters: {
        type: 'object',
        properties: {
          expr: { type: 'string', description: '表达式（mathjs 语法），例如 "(k+1)/x"' },
          variable: { type: 'string', description: '变量名称，默认 "x"' },
          points: { type: 'array', items: { type: 'number' }, description: '待检查的边界或候选点' },
          scope: { type: 'object', additionalProperties: { type: 'number' } },
        },
        required: ['expr', 'points'],
      },
    },
  },
];

export function executeTool(name, args) {
  try {
    const parsedArgs = typeof args === 'string' ? JSON.parse(args || '{}') : args || {};
    switch (name) {
      case 'evaluate':
        return evaluate(parsedArgs);
      case 'check_roots':
        return checkRoots(parsedArgs);
      case 'sample_function':
        return sampleFunction(parsedArgs);
      case 'check_domain':
        return checkDomain(parsedArgs);
      default:
        return { error: `未知工具：${name}` };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
