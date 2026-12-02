import assert from 'node:assert/strict';
import test from 'node:test';
import { monthlySettlement } from './accounting.mjs';

test('allocates reserves and reconciles partner-held income, expenses and transfers', () => {
  const settlement = monthlySettlement({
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
      { partner: 'Hamza', amount: 6_750_000 },
      { partner: 'Abdul Rehman', amount: -12_850_000 },
    ],
  });
  assert.equal(settlement.donationPercent, 1);
  assert.equal(settlement.donation, 500_000);
  assert.equal(settlement.equalShare, 17_250_000);
  assert.deepEqual(settlement.partners.map(partner => partner.due), [0, 0]);
});

test('keeps the shares equal to the paisa and reports a budget shortfall separately', () => {
  const base = { income: [{ recipient: 'Qualitx', amount: 1 }], expenses: [], transfers: [] };
  const positive = monthlySettlement({ ...base, budget: { salary: 0, office: 0 } });
  assert.equal(positive.equalShare, 49);
  assert.equal(positive.roundingReserve, 1);
  const shortfall = monthlySettlement({ ...base, budget: { salary: 1, office: 0 } });
  assert.equal(shortfall.remaining, -1);
  assert.equal(shortfall.equalShare, 0);
});
