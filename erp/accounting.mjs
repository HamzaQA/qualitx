export const bankRecipient = 'Qualitx';
export const partners = ['Hamza', 'Abdul Rehman'];
export const partnerNames = { Hamza: 'Hamza Majid', 'Abdul Rehman': 'Abdul Rehman' };

export function monthlySettlement({ income, expenses, budget, transfers }) {
  const totalIncome = income.reduce((total, row) => total + row.amount * 100, 0);
  const donationPercent = 1;
  const donation = (totalIncome / 100) * donationPercent;
  const salaryReserve = budget.salary * 100;
  const officeReserve = budget.office * 100;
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
