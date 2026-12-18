/**
 * 安全的单变量数学表达式求值器（不使用 eval / new Function）。
 * 支持：数字、变量 x、常数 pi / e、运算符 + - * / ^、括号、以及常见初等函数。
 */

type Token =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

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
      const num = Number(expr.slice(i, end));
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
  const tokens = tokenize(expr.replace(/\*\*/g, '^'));
  if (!tokens || tokens.length === 0) return null;

  return (x: number) => {
    let pos = 0;

    function peek(): Token | undefined {
      return tokens![pos];
    }

    function parseAdd(): number {
      let left = parseMul();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
        const op = (tokens![pos++] as { type: 'op'; value: string }).value;
        const right = parseMul();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseMul(): number {
      let left = parsePow();
      while (true) {
        const t = peek();
        if (t?.type === 'op' && (t.value === '*' || t.value === '/')) {
          pos++;
          const right = parsePow();
          left = t.value === '*' ? left * right : left / right;
        } else if (t?.type === 'id' || t?.type === 'lparen') {
          // 支持隐式乘法，如 2x 或 2(x+1)
          left = left * parsePow();
        } else {
          break;
        }
      }
      return left;
    }

    function parsePow(): number {
      const base = parseUnary();
      if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
        pos++;
        const exp = parsePow();
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary(): number {
      const t = peek();
      if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
        pos++;
        const v = parseUnary();
        return t.value === '-' ? -v : v;
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      const t = peek();
      if (!t) return NaN;
      if (t.type === 'num') {
        pos++;
        return t.value;
      }
      if (t.type === 'id') {
        pos++;
        if (t.value === 'x') return x;
        if (t.value === 'pi') return Math.PI;
        if (t.value === 'e') return Math.E;
        const fn = FUNCS[t.value];
        if (fn && peek()?.type === 'lparen') {
          pos++;
          const arg = parseAdd();
          if (peek()?.type === 'rparen') pos++;
          return fn(arg);
        }
        return NaN;
      }
      if (t.type === 'lparen') {
        pos++;
        const v = parseAdd();
        if (peek()?.type === 'rparen') pos++;
        return v;
      }
      return NaN;
    }

    const result = parseAdd();
    return pos === tokens!.length ? result : NaN;
  };
}
