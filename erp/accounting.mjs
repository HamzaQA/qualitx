export const bankRecipient = 'Qualitx';
export const partners = ['Hamza', 'Abdul Rehman'];
export const partnerNames = { Hamza: 'Hamza Majid', 'Abdul Rehman': 'Abdul Rehman' };

export const donationStartMonth = '2026-12';
export const donationRate = 5;

function monthIndex(month) {
  const [year, number] = month.split('-').map(Number);
  return year * 12 + number - 1;
}

export function donationAllocatedThrough(month, officeBudgets) {
  const end = monthIndex(month) + 1;
  return officeBudgets.reduce((total, { month: effectiveMonth, office }, index) => {
    const next = officeBudgets[index + 1];
    const until = next ? Math.min(end, monthIndex(next.month)) : end;
    return total + Math.max(0, until - monthIndex(effectiveMonth)) * office * donationRate;
  }, 0);
}

export function previousMonth(month) {
  const start = new Date(month + '-01T00:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - 1);
  return start.toISOString().split('T')[0].slice(0, -3);
}

export function monthlySettlement({ month, income, expenses, budget, transfers }) {
  const totalIncome = income.reduce((total, row) => total + row.amount * 100, 0);
  const donationPercent = month >= donationStartMonth ? donationRate : 0;
  const donation = budget.office * donationPercent;
  const salaryReserve = budget.salary * 100;
  const officeReserve = budget.office * 100 - donation;
  const remaining = totalIncome - donation - salaryReserve - officeReserve;
  const equalShare = Math.floor(Math.max(0, remaining) / 2);
  return {
    totalIncome, donation, donationPercent, salaryReserve, officeReserve, remaining, equalShare,
    roundingReserve: Math.max(0, remaining) - equalShare * 2,
    partners: partners.map(partner => {
      const held = income.filter(row => row.recipient === partner).reduce((total, row) => total + row.amount * 100, 0);
      const reimbursable = expenses.filter(row => row.payer === partner).reduce((total, row) => total + row.amount * 100, 0);
      const transferred = transfers.filter(row => row.partner === partner).reduce((total, row) => total + row.amount, 0);
      return { partner, held, reimbursable, transferred, due: equalShare + reimbursable - held + transferred };
    }),
  };
}
