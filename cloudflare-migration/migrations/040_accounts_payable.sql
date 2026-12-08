-- Cuentas por pagar: lo que la tienda le debe a sus proveedores (compras a
-- crédito de 8, 15 o 30 días) y los abonos con que se va pagando.
--
-- supplier_name se guarda aparte del supplier_id para que la cuenta siga
-- mostrando el nombre aunque el proveedor se renombre o se borre.
-- due_date es una fecha Colombia 'YYYY-MM-DD' (sin hora).

CREATE TABLE IF NOT EXISTS supplier_bills (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT NOT NULL,
  purchase_order_id TEXT,
  invoice_number TEXT,
  description TEXT,
  total REAL NOT NULL CHECK(total > 0),
  amount_paid REAL NOT NULL DEFAULT 0,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK(status IN ('pendiente', 'parcial', 'pagada')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_supplier_bills_tenant_status ON supplier_bills(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_supplier_bills_tenant_due ON supplier_bills(tenant_id, due_date);
CREATE INDEX IF NOT EXISTS idx_supplier_bills_supplier ON supplier_bills(tenant_id, supplier_id);

CREATE TABLE IF NOT EXISTS supplier_bill_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount > 0),
  payment_method TEXT NOT NULL CHECK(payment_method IN ('efectivo', 'nequi', 'transferencia', 'otro')),
  notes TEXT,
  -- Si el pago salió de la caja abierta, el movimiento de salida que se creó.
  cash_movement_id TEXT,
  created_by TEXT,
  created_by_name TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_supplier_bill_payments_bill ON supplier_bill_payments(tenant_id, bill_id);
