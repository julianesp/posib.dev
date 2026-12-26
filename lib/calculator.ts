// Calculadora básica del Punto de venta (botón redondo del carrito).
//
// Lógica pura, sin React, para poder probarla: un estado y una función que
// aplica cada tecla. Funciona como una calculadora de bolsillo: las
// operaciones se hacen en el orden en que se escriben (2 + 3 × 4 = 20).
// En pantalla los números van con punto de miles y coma decimal (es-CO).

export type CalcOp = '+' | '-' | '*' | '/';

export type CalcKey =
  | { type: 'digit'; digit: string }
  | { type: 'triple-zero' }
  | { type: 'decimal' }
  | { type: 'op'; op: CalcOp }
  | { type: 'equals' }
  | { type: 'clear' }
  | { type: 'backspace' };

export interface CalcState {
  /** Número que se ve, sin formato: dígitos, "." decimal y "-" opcional. */
  display: string;
  /** Primer número de la operación pendiente. */
  acc: number | null;
  op: CalcOp | null;
  /** El próximo dígito empieza un número nuevo (después de una operación o de "="). */
  fresh: boolean;
  /** Línea pequeña de arriba: "10.600 ×" o "10.600 × 3 =". */
  expr: string;
  error: string | null;
}

export const INITIAL_CALC: CalcState = {
  display: '0',
  acc: null,
  op: null,
  fresh: true,
  expr: '',
  error: null,
};

/** Dígitos máximos que se pueden escribir en un número (sin contar decimales de un resultado). */
export const MAX_DIGITS = 15;
const MAX_ABS = 1e15;

export const OP_SYMBOL: Record<CalcOp, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

/** Número que se ve en pantalla, con punto de miles y coma decimal. */
export function formatCalcNumber(raw: string): string {
  const negative = raw.startsWith('-');
  const body = negative ? raw.slice(1) : raw;
  const [intPart, fracPart] = body.split('.');
  const grouped = (intPart || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = negative ? '-' : '';
  return fracPart === undefined ? `${sign}${grouped}` : `${sign}${grouped},${fracPart}`;
}

/** Resultado como texto sin formato: sin errores de coma flotante ni notación científica. */
export function numberToRaw(value: number): string {
  if (Object.is(value, -0) || value === 0) return '0';
  const rounded = Math.round(value * 1e10) / 1e10;
  if (rounded === 0) return '0';
  let text = rounded.toFixed(10);
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text;
}

function parseRaw(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function digitCount(raw: string): number {
  return raw.replace(/[^0-9]/g, '').length;
}

function compute(a: number, op: CalcOp, b: number): { value: number } | { error: string } {
  let value: number;
  switch (op) {
    case '+':
      value = a + b;
      break;
    case '-':
      value = a - b;
      break;
    case '*':
      value = a * b;
      break;
    case '/':
      if (b === 0) return { error: 'No se puede dividir entre 0' };
      value = a / b;
      break;
  }
  if (!Number.isFinite(value) || Math.abs(value) >= MAX_ABS) {
    return { error: 'El número es muy grande' };
  }
  return { value };
}

function errorState(message: string, expr: string): CalcState {
  return { ...INITIAL_CALC, expr, error: message };
}

export function applyCalcKey(state: CalcState, key: CalcKey): CalcState {
  // Después de un error, cualquier tecla empieza de nuevo (y los dígitos cuentan).
  if (state.error) {
    if (key.type === 'digit' || key.type === 'decimal') {
      return applyCalcKey(INITIAL_CALC, key);
    }
    return INITIAL_CALC;
  }

  switch (key.type) {
    case 'digit': {
      if (!/^[0-9]$/.test(key.digit)) return state;
      // Un número nuevo después de "=" deja la cuenta anterior.
      const expr = state.fresh && state.op === null ? '' : state.expr;
      if (state.fresh) return { ...state, display: key.digit, fresh: false, expr };
      if (digitCount(state.display) >= MAX_DIGITS) return state;
      if (state.display === '0') return { ...state, display: key.digit };
      if (state.display === '-0') return { ...state, display: `-${key.digit}` };
      return { ...state, display: state.display + key.digit };
    }

    case 'triple-zero': {
      if (state.fresh || state.display === '0' || state.display === '-0') {
        return applyCalcKey(state, { type: 'digit', digit: '0' });
      }
      let next = state;
      for (let i = 0; i < 3; i++) next = applyCalcKey(next, { type: 'digit', digit: '0' });
      return next;
    }

    case 'decimal': {
      const expr = state.fresh && state.op === null ? '' : state.expr;
      if (state.fresh) return { ...state, display: '0.', fresh: false, expr };
      if (state.display.includes('.')) return state;
      return { ...state, display: `${state.display}.` };
    }

    case 'op': {
      const current = parseRaw(state.display);
      // Cambiar de operación antes de escribir el segundo número.
      if (state.op !== null && state.acc !== null && state.fresh) {
        return {
          ...state,
          op: key.op,
          expr: `${formatCalcNumber(numberToRaw(state.acc))} ${OP_SYMBOL[key.op]}`,
        };
      }
      let acc = current;
      if (state.op !== null && state.acc !== null) {
        const result = compute(state.acc, state.op, current);
        if ('error' in result) {
          return errorState(
            result.error,
            `${formatCalcNumber(numberToRaw(state.acc))} ${OP_SYMBOL[state.op]} ${formatCalcNumber(state.display)}`,
          );
        }
        acc = result.value;
      }
      const raw = numberToRaw(acc);
      return {
        display: raw,
        acc,
        op: key.op,
        fresh: true,
        expr: `${formatCalcNumber(raw)} ${OP_SYMBOL[key.op]}`,
        error: null,
      };
    }

    case 'equals': {
      if (state.op === null || state.acc === null) return state;
      const rhsRaw = numberToRaw(parseRaw(state.display));
      const expr = `${formatCalcNumber(numberToRaw(state.acc))} ${OP_SYMBOL[state.op]} ${formatCalcNumber(rhsRaw)} =`;
      const result = compute(state.acc, state.op, parseRaw(state.display));
      if ('error' in result) return errorState(result.error, expr);
      return {
        display: numberToRaw(result.value),
        acc: null,
        op: null,
        fresh: true,
        expr,
        error: null,
      };
    }

    case 'clear':
      return INITIAL_CALC;

    case 'backspace': {
      if (state.fresh) return state;
      let next = state.display.slice(0, -1);
      if (next === '' || next === '-') next = '0';
      return { ...state, display: next };
    }
  }
}

/** Tecla de la calculadora para una tecla del teclado del computador (o null). */
export function keyFromKeyboard(key: string): CalcKey | null {
  if (/^[0-9]$/.test(key)) return { type: 'digit', digit: key };
  switch (key) {
    case '.':
    case ',':
    case 'Decimal':
      return { type: 'decimal' };
    case '+':
      return { type: 'op', op: '+' };
    case '-':
      return { type: 'op', op: '-' };
    case '*':
    case 'x':
    case 'X':
      return { type: 'op', op: '*' };
    case '/':
      return { type: 'op', op: '/' };
    case '=':
    case 'Enter':
      return { type: 'equals' };
    case 'Backspace':
      return { type: 'backspace' };
    case 'Delete':
    case 'c':
    case 'C':
      return { type: 'clear' };
    default:
      return null;
  }
}

/** Atajo para probar: aplica una secuencia de teclas desde el inicio. */
export function runCalcKeys(keys: CalcKey[], from: CalcState = INITIAL_CALC): CalcState {
  return keys.reduce(applyCalcKey, from);
}
