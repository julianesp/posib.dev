/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react';
import { useEdgeSwipe } from '../swipe-menu';

function Harness(props: { isOpen: boolean; onOpen: () => void; onClose: () => void }) {
  useEdgeSwipe({ enabled: true, ...props });
  return <div data-testid="page"><input data-testid="campo" /></div>;
}

const touch = (type: string, x: number, y: number, target: EventTarget = document.body) => {
  const ev = new Event(type, { bubbles: true }) as Event & { touches: unknown[]; changedTouches: unknown[] };
  const t = [{ clientX: x, clientY: y }];
  ev.touches = type === 'touchend' ? [] : t;
  ev.changedTouches = t;
  target.dispatchEvent(ev);
};

const swipe = (x0: number, y0: number, x1: number, y1: number, target?: EventTarget) => {
  touch('touchstart', x0, y0, target);
  touch('touchmove', (x0 + x1) / 2, (y0 + y1) / 2, target);
  touch('touchend', x1, y1, target);
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
  localStorage.clear();
});

describe('deslizar para abrir el menú', () => {
  it('desde la izquierda hacia la derecha abre el menú', () => {
    const onOpen = jest.fn();
    render(<Harness isOpen={false} onOpen={onOpen} onClose={jest.fn()} />);
    swipe(20, 300, 200, 310);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('posib-swipe-used')).toBe('1');
  });

  it('no abre si empieza en la derecha, si es scroll vertical o si es corto', () => {
    const onOpen = jest.fn();
    render(<Harness isOpen={false} onOpen={onOpen} onClose={jest.fn()} />);
    swipe(300, 300, 390, 300); // empieza a la derecha
    swipe(20, 100, 60, 400); // scroll hacia abajo
    swipe(20, 300, 60, 300); // muy corto
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('no abre si el dedo empieza en un campo de texto', () => {
    const onOpen = jest.fn();
    const { getByTestId } = render(<Harness isOpen={false} onOpen={onOpen} onClose={jest.fn()} />);
    swipe(20, 300, 200, 300, getByTestId('campo'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('con el menú abierto, deslizar a la izquierda lo cierra', () => {
    const onClose = jest.fn();
    render(<Harness isOpen onOpen={jest.fn()} onClose={onClose} />);
    swipe(300, 300, 100, 300);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
