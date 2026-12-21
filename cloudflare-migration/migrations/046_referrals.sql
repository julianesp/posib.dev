-- Programa de referidos: el tendero que trae otra tienda gana un mes gratis.
--
-- referral_code: código corto del tendero (p. ej. K7XQ2M) que va en su enlace
--   posib.dev/?ref=K7XQ2M. Se crea la primera vez que abre "Recomienda y gana".
-- referrals: quién recomendó a quién. Una tienda solo puede tener UN
--   recomendador (referred_id UNIQUE). rewarded_at se llena cuando la tienda
--   recomendada paga su primer plan y el recomendador recibe su mes gratis
--   (ver apply-payment en routes/user-profiles.ts). Ver routes/referrals.ts.
ALTER TABLE user_profiles ADD COLUMN referral_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_referral_code
  ON user_profiles(referral_code)
  WHERE referral_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_id TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  referred_id TEXT NOT NULL UNIQUE REFERENCES user_profiles(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  rewarded_at TEXT,
  reward_payment_key TEXT
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);
