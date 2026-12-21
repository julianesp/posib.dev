/**
 * @jest-environment jsdom
 */
import {
  clearPendingReferral,
  normalizeReferralCode,
  readPendingReferral,
  referralCodeFromUrl,
  referralLink,
  savePendingReferral,
  whatsappShareUrl,
} from '@/lib/referrals';

beforeEach(() => localStorage.clear());

describe('códigos de referido', () => {
  it('limpia lo que escribe el tendero y rechaza lo que no es un código', () => {
    expect(normalizeReferralCode(' k7x-q2m ')).toBe('K7XQ2M');
    expect(normalizeReferralCode('K7XQ2')).toBe('');
    expect(normalizeReferralCode('K7XQ20')).toBe(''); // el 0 no existe en los códigos
    expect(normalizeReferralCode(undefined)).toBe('');
  });

  it('lee el código del enlace', () => {
    expect(referralCodeFromUrl('?ref=k7xq2m')).toBe('K7XQ2M');
    expect(referralCodeFromUrl('?utm_source=wa&ref=K7XQ2M')).toBe('K7XQ2M');
    expect(referralCodeFromUrl('?ref=<script>')).toBe('');
    expect(referralCodeFromUrl('')).toBe('');
  });

  it('arma el enlace y el mensaje de WhatsApp', () => {
    expect(referralLink('K7XQ2M')).toBe('https://posib.dev/?ref=K7XQ2M');
    const url = whatsappShareUrl('K7XQ2M');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.split('text=')[1])).toContain('https://posib.dev/?ref=K7XQ2M');
  });
});

describe('código pendiente mientras crea la cuenta', () => {
  it('se guarda, se lee y se borra', () => {
    savePendingReferral('k7xq2m');
    expect(readPendingReferral()).toBe('K7XQ2M');
    clearPendingReferral();
    expect(readPendingReferral()).toBe('');
  });

  it('vence a los 60 días', () => {
    const t0 = Date.UTC(2026, 11, 1);
    savePendingReferral('K7XQ2M', t0);
    expect(readPendingReferral(t0 + 59 * 86_400_000)).toBe('K7XQ2M');
    expect(readPendingReferral(t0 + 61 * 86_400_000)).toBe('');
  });

  it('ignora un código inválido', () => {
    savePendingReferral('nada');
    expect(readPendingReferral()).toBe('');
  });
});
