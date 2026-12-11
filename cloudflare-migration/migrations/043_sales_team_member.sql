-- Quién hizo la venta cuando es un empleado (team member). cashier_id tiene FK a
-- user_profiles (siempre el dueño), así que el empleado va en columnas aparte.
-- El Worker las llena desde la sesión, nunca desde lo que mande el POS.
ALTER TABLE sales ADD COLUMN team_member_id TEXT;
ALTER TABLE sales ADD COLUMN cashier_name TEXT;
