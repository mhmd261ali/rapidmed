const express = require('express');

const { pool } = require('../db');
const { requireAuth } = require('../auth');
const { asyncHandler, fail } = require('../http');

const router = express.Router();
router.use(requireAuth);

const MONTH = /^\d{4}-\d{2}$/;

function monthBounds(month) {
  const [year, part] = month.split('-').map(Number);
  const last = new Date(year, part, 0).getDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, '0')}`,
  };
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthInstants(month) {
  const [year, part] = month.split('-').map(Number);
  return [new Date(year, part - 1, 1).toISOString(), new Date(year, part, 1).toISOString()];
}

function shiftMonth(month, amount) {
  const [year, part] = month.split('-').map(Number);
  const date = new Date(year, part - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

async function purchaseStatusCounts(month) {
  const { from, to } = monthBounds(month);
  const result = await pool.query(
    `
    SELECT
      COUNT(*) FILTER (WHERE status IN ('prepared', 'delivered', 'paid'))::int AS purchases,
      COUNT(*) FILTER (WHERE status = 'prepared')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
      COUNT(*) FILTER (WHERE status = 'paid')::int AS paid
    FROM pharmacy_orders
    WHERE bought_on >= $1::date
      AND bought_on <= $2::date
    `,
    [from, to],
  );
  const row = result.rows[0] || {};
  return {
    month,
    purchases: Number(row.purchases) || 0,
    pending: Number(row.pending) || 0,
    delivered: Number(row.delivered) || 0,
    paid: Number(row.paid) || 0,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const month = String(req.query.month || currentMonth()).trim();
    if (!MONTH.test(month)) throw fail(400, 'Choose a month.');
    const previousMonth = shiftMonth(month, -1);
    const { from, to } = monthBounds(month);
    const range = [from, to];
    const priced = monthInstants(month);

    const [pharmacyResult, visitResult, purchaseResult, expenseResult, paymentResult, equipmentResult, previousBars, currentBars] = await Promise.all([
      pool.query(
        `
        SELECT
          p.id,
          p.name,
          p.governorate,
          COALESCE(p.village, p.city, '') AS village,
          to_char(p.last_visit, 'YYYY-MM-DD') AS "lastVisit",
          (
            SELECT COUNT(*)::int
            FROM pharmacy_visits v
            WHERE v.pharmacy_id = p.id
              AND v.visited_on >= $1::date
              AND v.visited_on <= $2::date
          ) AS visits,
          (
            SELECT COUNT(*)::int
            FROM pharmacy_orders o
            WHERE o.pharmacy_id = p.id
              AND o.status = 'paid'
              AND o.bought_on >= $1::date
              AND o.bought_on <= $2::date
          ) AS purchases,
          (
            SELECT COALESCE(SUM(i.quantity * i.unit_price), 0)::float8
            FROM pharmacy_orders o
            JOIN pharmacy_order_items i ON i.order_id = o.id
            WHERE o.pharmacy_id = p.id
              AND o.status = 'paid'
              AND o.bought_on >= $1::date
              AND o.bought_on <= $2::date
          ) AS spent
        FROM pharmacies p
        ORDER BY visits DESC, spent DESC, p.name
        `,
        range,
      ),
      pool.query(
        `
        SELECT
          COUNT(*)::int AS visits,
          COUNT(DISTINCT pharmacy_id)::int AS "visitedPharmacies"
        FROM pharmacy_visits
        WHERE visited_on >= $1::date
          AND visited_on <= $2::date
        `,
        range,
      ),
      pool.query(
        `
        SELECT
          COUNT(DISTINCT o.id)::int AS orders,
          COALESCE(SUM(i.quantity * i.unit_price), 0)::float8 AS total,
          COALESCE(
            SUM(
              i.quantity * GREATEST(i.unit_price - COALESCE(inst.paid_price, 0), 0)
            ),
            0
          )::float8 AS "actualIncome",
          COALESCE(SUM(i.quantity * COALESCE(inst.paid_price, 0)), 0)::float8 AS cost
        FROM pharmacy_orders o
        LEFT JOIN pharmacy_order_items i ON i.order_id = o.id
        LEFT JOIN instruments inst ON inst.id = i.instrument_id
        WHERE o.status = 'paid'
          AND o.bought_on >= $1::date
          AND o.bought_on <= $2::date
        `,
        range,
      ),
      pool.query(
        `
        SELECT COALESCE(SUM(quantity * paid_price), 0)::float8 AS total
        FROM instrument_stock_additions
        WHERE paid_price > 0
          AND added_at >= $1::timestamptz
          AND added_at < $2::timestamptz
        `,
        priced,
      ),
      pool.query(`SELECT COALESCE(SUM(amount), 0)::float8 AS total FROM outcome_payments WHERE month = $1`, [month]),
      pool.query(
        `
        SELECT
          COUNT(*)::int AS items,
          COALESCE(SUM(quantity), 0)::int AS quantity
        FROM instruments
        `,
      ),
      purchaseStatusCounts(previousMonth),
      purchaseStatusCounts(month),
    ]);

    const pharmacies = pharmacyResult.rows.map((row) => ({
      ...row,
      visits: Number(row.visits) || 0,
      purchases: Number(row.purchases) || 0,
      spent: Math.round((Number(row.spent) || 0) * 100) / 100,
    }));
    const totalPharmacies = pharmacies.length;
    const totalVisits = Number(visitResult.rows[0]?.visits) || 0;
    const visitedPharmacies = Number(visitResult.rows[0]?.visitedPharmacies) || 0;
    const totalPurchases = Number(purchaseResult.rows[0]?.orders) || 0;
    const totalIncome = Math.round((Number(purchaseResult.rows[0]?.total) || 0) * 100) / 100;
    const actualIncome = Math.round((Number(purchaseResult.rows[0]?.actualIncome) || 0) * 100) / 100;
    const purchaseCost = Math.round((Number(purchaseResult.rows[0]?.cost) || 0) * 100) / 100;
    const marginPercent = totalIncome ? Math.round((actualIncome / totalIncome) * 1000) / 10 : 0;
    const totalOutcome = Math.round(((Number(expenseResult.rows[0]?.total) || 0) + (Number(paymentResult.rows[0]?.total) || 0)) * 100) / 100;

    res.json({
      totalPharmacies,
      totalVisits,
      visitedPharmacies,
      notVisited: Math.max(totalPharmacies - visitedPharmacies, 0),
      totalPurchases,
      totalIncome,
      actualIncome,
      purchaseCost,
      marginPercent,
      totalOutcome,
      totalEquipment: Number(equipmentResult.rows[0]?.items) || 0,
      equipmentQuantity: Number(equipmentResult.rows[0]?.quantity) || 0,
      purchaseBars: {
        previous: previousBars,
        current: currentBars,
      },
      pharmacies,
      // Legacy clinic fields, kept empty so older screens do not break.
      totalSessions: 0,
      completed: 0,
      scheduled: 0,
      cancelled: 0,
      therapies: [],
      therapists: [],
      patients: [],
    });
  }),
);

module.exports = router;
