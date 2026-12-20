/**
 * 安全的单变量数学表达式求值器（不使用 eval / new Function）。
 * 支持：数字、变量 x、常数 pi / e、运算符 + - * / ^、括号、以及常见初等函数。
 * 优先级严格遵循数学规范：括号/函数 > 幂运算（右结合）> 一元正负号（位于幂底数外、幂指数内）> 乘除/隐式乘法 > 加减。
 */

type Token =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

type EvalFn = (x: number) => number;

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  sqrt: Math.sqrt,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
};

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let end = i;
      while (end < expr.length && /[0-9.]/.test(expr[end])) end++;
      const slice = expr.slice(i, end);
      if (slice === '.' || (slice.match(/\./g)?.length ?? 0) > 1) return null;
      const num = Number(slice);
      if (!Number.isFinite(num)) return null;
      tokens.push({ type: 'num', value: num });
      i = end;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let end = i;
      while (end < expr.length && /[a-zA-Z]/.test(expr[end])) end++;
      tokens.push({ type: 'id', value: expr.slice(i, end).toLowerCase() });
      i = end;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

export function compileMathExpr(expr: string): ((x: number) => number) | null {
  if (typeof expr !== 'string' || !expr.trim()) return null;
  const tokens = tokenize(expr.replace(/\*\*/g, '^'));
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  function peek(): Token | undefined {
    return tokens![pos];
  }

  function parseAdd(): EvalFn | null {
    let left = parseMul();
    if (!left) return null;
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; value: string }).value === '+' || (peek() as { type: 'op'; value: string }).value === '-')) {
      const op = (tokens![pos++] as { type: 'op'; value: string }).value;
      const right = parseMul();
      if (!right) return null;
      const l: EvalFn = left;
      const r: EvalFn = right;
      left = op === '+' ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
    }
    return left;
  }

  function parseMul(): EvalFn | null {
    let left = parseUnary();
    if (!left) return null;
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.value === '*' || t.value === '/')) {
        pos++;
        const right = parseUnary();
        if (!right) return null;
        const l: EvalFn = left;
        const r: EvalFn = right;
        left = t.value === '*' ? (x) => l(x) * r(x) : (x) => l(x) / r(x);
      } else if (t?.type === 'id' || t?.type === 'lparen') {
        // 隐式乘法，如 2x、2x^2、2(x+1)
        const right = parsePow();
        if (!right) return null;
        const l: EvalFn = left;
        const r: EvalFn = right;
        left = (x) => l(x) * r(x);
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): EvalFn | null {
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      pos++;
      const operand = parseUnary();
      if (!operand) return null;
      return t.value === '-' ? (x) => -operand(x) : operand;
    }
    return parsePow();
  }

  function parsePow(): EvalFn | null {
    const base = parsePrimary();
    if (!base) return null;
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      pos++;
      // 指数位置允许一元负号（2^-2 = 0.25）和右结合（2^3^2 = 512）
      const exp = parseUnary();
      if (!exp) return null;
      return (x) => Math.pow(base(x), exp(x));
    }
    return base;
  }

  function parsePrimary(): EvalFn | null {
    const t = peek();
    if (!t) return null;
    if (t.type === 'num') {
      pos++;
      const val = t.value;
      return () => val;
    }
    if (t.type === 'id') {
      pos++;
      if (t.value === 'x') return (x) => x;
      if (t.value === 'pi') return () => Math.PI;
      if (t.value === 'e') return () => Math.E;
      const fn = FUNCS[t.value];
      if (fn && peek()?.type === 'lparen') {
        pos++;
        const arg = parseAdd();
        if (!arg || peek()?.type !== 'rparen') return null;
        pos++;
        return (x) => fn(arg(x));
      }
      return null;
    }
    if (t.type === 'lparen') {
      pos++;
      const inner = parseAdd();
      if (!inner || peek()?.type !== 'rparen') return null;
      pos++;
      return inner;
    }
    return null;
  }

  const compiled = parseAdd();
  if (!compiled || pos !== tokens.length) return null;
  return compiled;
}
