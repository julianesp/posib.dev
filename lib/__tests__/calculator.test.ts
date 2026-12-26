import {
  INITIAL_CALC,
  applyCalcKey,
  formatCalcNumber,
  keyFromKeyboard,
  numberToRaw,
  runCalcKeys,
  type CalcKey,
} from '../calculator';

/** Teclas a partir de un texto: "12+3=" → dígitos, operaciones e igual. */
function keys(text: string): CalcKey[] {
  return [...text].map((ch) => {
    if (ch === 'K') return { type: 'triple-zero' } as CalcKey;
    if (ch === '<') return { type: 'backspace' } as CalcKey;
    const key = keyFromKeyboard(ch);
    if (!key) throw new Error(`tecla desconocida: ${ch}`);
    return key;
  });
}

const screen = (text: string) => formatCalcNumber(runCalcKeys(keys(text)).display);

describe('formatCalcNumber', () => {
  it('pone punto de miles y coma decimal', () => {
    expect(formatCalcNumber('0')).toBe('0');
    expect(formatCalcNumber('10600')).toBe('10.600');
    expect(formatCalcNumber('1234567.5')).toBe('1.234.567,5');
    expect(formatCalcNumber('-25000')).toBe('-25.000');
  });

  it('muestra la coma y los ceros mientras se escriben', () => {
    expect(formatCalcNumber('12.')).toBe('12,');
    expect(formatCalcNumber('0.50')).toBe('0,50');
  });
});

describe('numberToRaw', () => {
  it('quita los errores de coma flotante', () => {
    expect(numberToRaw(0.1 + 0.2)).toBe('0.3');
    expect(numberToRaw(10 / 3)).toBe('3.3333333333');
  });

  it('no usa notación científica', () => {
    expect(numberToRaw(0.0000001)).toBe('0.0000001');
    expect(numberToRaw(1e14)).toBe('100000000000000');
  });

  it('el cero negativo se ve como cero', () => {
    expect(numberToRaw(-0)).toBe('0');
  });
});

describe('applyCalcKey', () => {
  it('empieza en cero', () => {
    expect(INITIAL_CALC.display).toBe('0');
    expect(INITIAL_CALC.expr).toBe('');
  });

  it('suma, resta, multiplica y divide', () => {
    expect(screen('10600+2500=')).toBe('13.100');
    expect(screen('50000-13100=')).toBe('36.900');
    expect(screen('3500*3=')).toBe('10.500');
    expect(screen('10000/4=')).toBe('2.500');
  });

  it('opera en el orden en que se escribe, como una calculadora de bolsillo', () => {
    expect(screen('2+3*4=')).toBe('20');
  });

  it('muestra el resultado parcial al encadenar operaciones', () => {
    const state = runCalcKeys(keys('1000+2000+'));
    expect(formatCalcNumber(state.display)).toBe('3.000');
    expect(state.expr).toBe('3.000 +');
  });

  it('muestra la cuenta completa después de "="', () => {
    expect(runCalcKeys(keys('10600*3=')).expr).toBe('10.600 × 3 =');
  });

  it('cambia la operación si se toca otra antes del segundo número', () => {
    const state = runCalcKeys(keys('100+-'));
    expect(state.op).toBe('-');
    expect(state.expr).toBe('100 −');
    expect(screen('100+-30=')).toBe('70');
  });

  it('acepta coma o punto como decimal', () => {
    expect(screen('1,5+1.25=')).toBe('2,75');
    expect(screen(',5')).toBe('0,5');
  });

  it('no deja poner dos comas en un número', () => {
    expect(screen('1,,5')).toBe('1,5');
  });

  it('la tecla 000 agrega tres ceros', () => {
    expect(screen('5K')).toBe('5.000');
    expect(screen('K')).toBe('0');
    expect(screen('1K+500=')).toBe('1.500');
  });

  it('borra el último dígito y vuelve a cero', () => {
    expect(screen('1234<')).toBe('123');
    expect(screen('5<')).toBe('0');
  });

  it('no borra un resultado con la flecha', () => {
    expect(screen('2*3=<')).toBe('6');
  });

  it('C deja todo en cero', () => {
    const state = runCalcKeys(keys('25+5C'));
    expect(state).toEqual(INITIAL_CALC);
  });

  it('un número nuevo después de "=" empieza otra cuenta', () => {
    const state = runCalcKeys(keys('2+2=7'));
    expect(state.display).toBe('7');
    expect(state.expr).toBe('');
    expect(screen('2+2=7+1=')).toBe('8');
  });

  it('sigue operando con el resultado', () => {
    expect(screen('2+2=*10=')).toBe('40');
  });

  it('"=" sin segundo número usa el mismo número', () => {
    expect(screen('5*=')).toBe('25');
  });

  it('"=" sin operación no cambia nada', () => {
    expect(screen('42=')).toBe('42');
  });

  it('avisa al dividir entre cero y se recupera con la siguiente tecla', () => {
    const state = runCalcKeys(keys('8/0='));
    expect(state.error).toBe('No se puede dividir entre 0');
    expect(state.expr).toBe('8 ÷ 0 =');
    expect(formatCalcNumber(applyCalcKey(state, { type: 'digit', digit: '3' }).display)).toBe('3');
    expect(applyCalcKey(state, { type: 'op', op: '+' })).toEqual(INITIAL_CALC);
  });

  it('avisa si el resultado es muy grande', () => {
    expect(runCalcKeys(keys('999999999999999*10=')).error).toBe('El número es muy grande');
  });

  it('no deja escribir más de 15 dígitos', () => {
    expect(runCalcKeys(keys('1234567890123456789')).display).toBe('123456789012345');
  });

  it('da números negativos', () => {
    expect(screen('500-800=')).toBe('-300');
    expect(screen('-5=')).toBe('-5');
  });
});

describe('keyFromKeyboard', () => {
  it('reconoce números, operaciones y teclas de borrar', () => {
    expect(keyFromKeyboard('7')).toEqual({ type: 'digit', digit: '7' });
    expect(keyFromKeyboard('*')).toEqual({ type: 'op', op: '*' });
    expect(keyFromKeyboard('Enter')).toEqual({ type: 'equals' });
    expect(keyFromKeyboard('Backspace')).toEqual({ type: 'backspace' });
    expect(keyFromKeyboard('Delete')).toEqual({ type: 'clear' });
    expect(keyFromKeyboard('a')).toBeNull();
  });
});
