/* Income tax, TDS and payroll rule book (Income-tax Act 2025, in force from 1-4-2026; tax year 2026-27).
   Shown at More > Income tax & TDS rule book. TDS rates and payment codes themselves live in TDSN in index.html.
   The twice-monthly rules check updates this file: keep `checked` and `changes` current. */
window.IT_RULES = {
  checked: '2026-12-21',
  taxYear: '2026-27',
  newRegime: { std: 75000, rebateUpTo: 1200000, cess: 4,
    slabs: [[400000, 0], [800000, 5], [1200000, 10], [1600000, 15], [2000000, 20], [2400000, 25], [null, 30]] },
  oldRegime: { std: 50000, rebateUpTo: 500000, cess: 4,
    slabs: [[250000, 0], [500000, 5], [1000000, 20], [null, 30]], note: 'Below 60 years. Senior citizens: nil up to ₹3 lakh; 80 and above: nil up to ₹5 lakh.' },
  itrDue: [
    { f: 'Salaried, pension, other income (ITR-1 / ITR-2), no audit', d: '07-31' },
    { f: 'Business or profession, no audit (ITR-3 / ITR-4, incl. presumptive)', d: '08-31' },
    { f: 'Accounts that need tax audit (Form 26, was 3CA/3CB/3CD)', d: '10-31' },
    { f: 'Transfer pricing report cases', d: '11-30' },
    { f: 'Belated return', d: '12-31' },
    { f: 'Revised return', d: '03-31', next: true }],
  advanceTax: [['06-15', 15], ['09-15', 45], ['12-15', 75], ['03-15', 100]],
  tdsDue: [
    { f: 'TDS / TCS payment (March deductions: 30 April)', every: 'month', day: 7 },
    { f: 'Quarterly TDS statements: Form 138 (salary, was 24Q), Form 140 (residents, was 26Q), Form 144 (non-residents, was 27Q); TCS Form 143 (was 27EQ)', dates: ['07-31', '10-31', '01-31', '05-31'] },
    { f: 'Form 131 TDS certificate (was 16A)', dates: ['08-15', '11-15', '02-15', '06-15'] },
    { f: 'Form 130 salary certificate (was Form 16)', dates: ['06-15'] }],
  forms: [['Form 16', 'Form 130'], ['Form 16A', 'Form 131'], ['Form 24Q', 'Form 138'], ['Form 26Q', 'Form 140'], ['Form 27Q', 'Form 144'], ['Form 27EQ', 'Form 143'], ['Form 26AS', 'Form 168'], ['Form 3CA/3CB/3CD', 'Form 26'], ['Form 15G / 15H', 'Form 121'], ['Form 12BB', 'Form 124']],
  payroll: [
    ['PF wage ceiling', '₹25,000 a month from 17-09-2026 (S.O. 5109(E)); ₹15,000 before'],
    ['PF rates', 'Employee 12%; employer 12% (8.33% to EPS on wages up to the ceiling, rest to EPF); admin 0.5% (min ₹500), EDLI 0.5%'],
    ['ESI', 'Wages up to ₹21,000 a month; employee 0.75% (nil if daily wage up to ₹176), employer 3.25%'],
    ['Kerala profession tax (half-year income)', 'Up to ₹11,999 nil; ₹12,000–17,999 ₹320; ₹18,000–29,999 ₹450; ₹30,000–44,999 ₹600; ₹45,000–99,999 ₹750; ₹1,00,000–1,24,999 ₹1,000; ₹1,25,000+ ₹1,250'],
    ['PF / ESI payment', 'By the 15th of the next month']],
  changes: [
    { d: '2026-09-17', t: 'EPF wage ceiling raised from ₹15,000 to ₹25,000 a month (EPF, EPS, EDLI).', app: 'Payroll uses ₹25,000 for months from 17-09-2026.' },
    { d: '2026-04-01', t: 'Income-tax Act 2025 and Income-tax Rules 2026 in force: TDS under section 393, new form numbers (Form 16 → 130, 26Q → 140, 24Q → 138).', app: 'TDS report, Form 140 Excel and payroll use the new sections and forms.' },
    { d: '2026-04-01', t: 'ITR due date for non-audit business / profession moved to 31 August; revised return allowed till 31 March.', app: 'Shown in the due dates here.' }]
};
