import assert from 'node:assert/strict';
import test from 'node:test';
import { donationAllocatedThrough, monthlySettlement, previousMonth } from './accounting.mjs';

test('allocates reserves and reconciles partner-held income, expenses and transfers', () => {
  const settlement = monthlySettlement({
    month: '2026-12',
    income: [
      { recipient: 'Qualitx', amount: 200_000 },
      { recipient: 'Hamza', amount: 250_000 },
      { recipient: 'Abdul Rehman', amount: 50_000 },
    ],
    expenses: [
      { payer: 'Qualitx', amount: 20_000 },
      { payer: 'Hamza', amount: 10_000 },
      { payer: 'Abdul Rehman', amount: 6_000 },
    ],
    budget: { salary: 100_000, office: 50_000 },
    transfers: [
      { partner: 'Hamza', amount: 6_500_000 },
      { partner: 'Abdul Rehman', amount: -13_100_000 },
    ],
  });
  assert.equal(settlement.donationPercent, 5);
  assert.equal(settlement.donation, 250_000);
  assert.equal(settlement.officeReserve, 4_750_000);
  assert.equal(settlement.equalShare, 17_500_000);
  assert.deepEqual(settlement.partners.map(partner => partner.due), [0, 0]);
});

test('handles a zero donation and reports a budget shortfall', () => {
  const base = { month: '2026-12', income: [{ recipient: 'Qualitx', amount: 1 }], expenses: [], transfers: [] };
  const positive = monthlySettlement({ ...base, budget: { salary: 0, office: 0 } });
  assert.equal(positive.equalShare, 50);
  assert.equal(positive.roundingReserve, 0);
  const shortfall = monthlySettlement({ ...base, budget: { salary: 1, office: 1 } });
  assert.equal(shortfall.remaining, -100);
  assert.equal(shortfall.equalShare, 0);
});

test('uses the prior pay period, including the January rollover', () => {
  assert.equal(previousMonth('2026-12'), '2026-11');
  assert.equal(previousMonth('2027-01'), '2026-12');
});

test('starts donations in December and carries forward each month at its office budget', () => {
  const budgets = [{ month: '2026-12', office: 50000 }, { month: '2027-02', office: 60000 }];
  assert.equal(donationAllocatedThrough('2026-11', budgets), 0);
  assert.equal(donationAllocatedThrough('2026-12', budgets), 250000);
  assert.equal(donationAllocatedThrough('2027-01', budgets), 500000);
  assert.equal(donationAllocatedThrough('2027-02', budgets), 800000);
  const november = monthlySettlement({ month: '2026-11', income: [], expenses: [], transfers: [], budget: { salary: 0, office: 50000 } });
  assert.equal(november.donation, 0);
  assert.equal(november.officeReserve, 5000000);
});
