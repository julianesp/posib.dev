/**
 * Enlace del correo de cuenta inactiva (utils/inactive-accounts.ts). Público:
 * la persona llega desde el correo sin sesión; el token (64 hex, solo su hash
 * se guarda) es la prueba de que el correo es suyo y deja de servir en cuanto
 * el aviso se resuelve.
 *
 *   GET  /api/account-notice/:token         estado del aviso (correo enmascarado)
 *   POST /api/account-notice/:token/delete  eliminar la cuenta ya
 *   POST /api/account-notice/:token/keep    conservarla
 */
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { findNoticeByToken, keepByNotice, maskEmail, selfDeleteByNotice } from '../utils/inactive-accounts';

const app = new Hono<AppEnv>();

app.get('/:token', async (c) => {
  const notice = await findNoticeByToken(c.env, c.req.param('token'));
  if (!notice) return c.json({ success: false, error: 'Enlace no válido' }, 404);
  return c.json({
    success: true,
    data: {
      email: maskEmail(notice.email),
      store_name: notice.store_name,
      delete_after: notice.delete_after,
      status: notice.status,
    },
  });
});

app.post('/:token/delete', async (c) => {
  const notice = await findNoticeByToken(c.env, c.req.param('token'));
  if (!notice) return c.json({ success: false, error: 'Enlace no válido' }, 404);
  if (notice.status !== 'pending') {
    return c.json({ success: false, error: 'Este enlace ya se usó', status: notice.status }, 409);
  }
  try {
    const deleted = await selfDeleteByNotice(c.env, notice);
    if (!deleted) return c.json({ success: false, error: 'Esta cuenta ya no se puede eliminar desde aquí' }, 409);
    return c.json({ success: true, data: { status: 'self_deleted' } });
  } catch (error) {
    console.error('[account-notice] error al eliminar:', error);
    return c.json({ success: false, error: 'No pudimos eliminar la cuenta. Intenta de nuevo.' }, 500);
  }
});

app.post('/:token/keep', async (c) => {
  const notice = await findNoticeByToken(c.env, c.req.param('token'));
  if (!notice) return c.json({ success: false, error: 'Enlace no válido' }, 404);
  if (notice.status !== 'pending') {
    return c.json({ success: false, error: 'Este enlace ya se usó', status: notice.status }, 409);
  }
  await keepByNotice(c.env, notice);
  return c.json({ success: true, data: { status: 'kept' } });
});

export default app;
