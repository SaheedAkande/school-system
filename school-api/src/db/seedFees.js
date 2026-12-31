import { createStores } from "../store/index.js";
 
// Sample fees, so there is something to bill and pay. Each school has its own
// plan, in its own currency (amounts are in the SMALLEST unit: 150000 = 1,500.00).
const PLANS = {
  "my-school": {
    items: [
      { name: "Tuition", amountMinor: 150000 },
      { name: "Exam fee", amountMinor: 25000 },
      { name: "Lab fee", amountMinor: 10000, className: "Grade 6A" }
    ],
    // Amina's family has already paid 1,000.00 in cash
    payments: [{ studentId: "s1", amountMinor: 100000, method: "cash", note: "Paid at the office" }]
  },
  hilltop: {
    items: [
      { name: "Tuition", amountMinor: 90000 },
      { name: "Exam fee", amountMinor: 10000 }
    ],
    payments: []
  }
};
 
// Creates the fee items for the CURRENT term, bills them, and records any sample payments.
// Does nothing if the school already has fee items.
export async function seedFees(pool, { schoolSlug }) {
  const stores = createStores(pool);
  const plan = PLANS[schoolSlug];
  const school = await stores.schoolStore.findBySlug(schoolSlug);
  if (!plan || !school) return false;
 
  const academics = stores.academicStore.forSchool(school.id);
  const ledger = stores.ledgerStore.forSchool(school.id);
  const term = await academics.getCurrentTerm();
  if ((await ledger.listFeeItems(term.id)).length > 0) return false;
 
  const classes = await academics.listClasses();
  for (const item of plan.items) {
    const cls = item.className ? classes.find((c) => c.name === item.className) : null;
    await ledger.createFeeItem({ termId: term.id, classId: cls ? cls.id : null, name: item.name, amountMinor: item.amountMinor });
  }
 
  const admin = (await pool.query("SELECT id FROM users WHERE school_id = $1 AND role = 'admin' LIMIT 1", [school.id])).rows[0];
  await ledger.billTerm(term.id, admin?.id ?? null);
 
  const payments = stores.paymentStore.forSchool(school.id);
  for (const p of plan.payments) {
    await payments.recordOffline({
      studentId: p.studentId,
      amountMinor: p.amountMinor,
      method: p.method,
      note: p.note,
      reference: "seed_" + p.studentId,
      createdBy: admin?.id ?? null
    });
  }
  return true;
}