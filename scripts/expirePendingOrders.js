require('dotenv').config();
const { pool, withTransaction } = require('../src/config/database');
const GRACE_MINUTES = Math.max(5, Number(process.env.PENDING_PAYMENT_EXPIRY_MINUTES) || 30);

async function main() {
  let expired = 0;
  const [candidates] = await pool.execute(
    `SELECT o.id
       FROM orders o
       JOIN payments p ON p.order_id = o.id
      WHERE o.payment_method = 'razorpay'
        AND o.payment_status IN ('pending','failed')
        AND o.order_status = 'pending'
        AND p.status IN ('created','failed')
        AND o.updated_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
      GROUP BY o.id
      ORDER BY o.id ASC
      LIMIT 200`,
    [GRACE_MINUTES]
  );

  for (const candidate of candidates) {
    const changed = await withTransaction(async (conn) => {
      const [orders] = await conn.execute(
        `SELECT id, coupon_code, order_status, payment_status
           FROM orders
          WHERE id = ? FOR UPDATE`,
        [candidate.id]
      );
      const order = orders[0];
      if (!order || order.order_status !== 'pending' || !['pending','failed'].includes(order.payment_status)) return false;

      const [items] = await conn.execute(
        'SELECT variant_id, quantity FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL',
        [order.id]
      );
      for (const item of items) {
        await conn.execute(
          'UPDATE inventory SET reserved_quantity = GREATEST(0, reserved_quantity - ?) WHERE variant_id = ?',
          [item.quantity, item.variant_id]
        );
        await conn.execute(
          `INSERT INTO inventory_movements(variant_id,movement_type,quantity,reference_type,reference_id,note)
           VALUES(?,'release',?,'order',?,'Expired unpaid Razorpay order')`,
          [item.variant_id, item.quantity, order.id]
        );
      }
      if (order.coupon_code) {
        await conn.execute('UPDATE coupons SET used_count = GREATEST(0, used_count - 1) WHERE code = ?', [order.coupon_code]);
        await conn.execute('DELETE FROM coupon_redemptions WHERE order_id = ?', [order.id]);
      }
      await conn.execute("UPDATE payments SET status='failed' WHERE order_id=? AND provider='razorpay' AND status='created'", [order.id]);
      await conn.execute("UPDATE orders SET order_status='cancelled',payment_status='failed',admin_note='Automatically cancelled after unpaid payment window expired' WHERE id=?", [order.id]);
      return true;
    });
    if (changed) expired += 1;
  }

  const [cartResult] = await pool.execute(
    'DELETE FROM carts WHERE customer_id IS NULL AND expires_at IS NOT NULL AND expires_at < UTC_TIMESTAMP()'
  );
  console.log(`Maintenance complete. Expired unpaid orders: ${expired}. Expired guest carts removed: ${cartResult.affectedRows}.`);
}

main().catch((error) => {
  console.error('Order maintenance failed:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await pool.end();
});
