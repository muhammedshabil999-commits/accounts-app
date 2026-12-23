/* GST rule book for the Accounts app.
   Every GST rate, threshold, code list and due date the app uses lives here, so a rule change
   means editing this one file. When you change anything:
     1. update `checked` and add a line at the top of `changes`,
     2. bump APPV in index.html and VERSION in sw.js so installed phones pick it up.
   Sources to check: cbic-gst.gov.in (notifications, circulars), gst.gov.in (news & advisories),
   gstcouncil.gov.in (council meeting decisions), tutorial.gst.gov.in (offline tool / JSON). */
window.GST_RULES = {
  checked: '2026-12-20',

  /* Tax rates offered in voucher, invoice and item forms.
     `until` = last date the rate was normally in use. The app still allows it (for old bills),
     but labels it "old" and warns in GSTR-1 if a later sale uses it. */
  rates: [
    { r: 0, n: 'Nil / exempt' },
    { r: 0.25, n: 'Rough precious stones' },
    { r: 1.5, n: 'Cut & polished diamonds' },
    { r: 3, n: 'Gold, silver, jewellery' },
    { r: 5, n: 'Merit rate (GST 2.0)' },
    { r: 12, n: 'Removed in GST 2.0', until: '2025-09-21' },
    { r: 18, n: 'Standard rate' },
    { r: 28, n: 'Removed (last used for tobacco)', until: '2026-01-31' },
    { r: 40, n: 'Luxury / sin goods (from 22-09-2025)' }
  ],

  /* GSTR-1 B2CL: inter-state invoice to an unregistered buyer above this value. */
  b2cl: [{ from: '2024-08', limit: 100000 }, { from: '2017-07', limit: 250000 }],

  /* "version" written in the GSTR-1 JSON (matches the GST offline tool schema). */
  gstr1JsonVersion: 'GST3.2.3',

  /* HSN digits needed in GSTR-1 Table 12, by last year's turnover (AATO). */
  hsnDigits: { upto5cr: 4, above5cr: 6 },

  /* Due dates shown in the rule book. day = day of the month after the period. */
  due: [
    { f: 'GSTR-1 (monthly)', day: 11, every: 'month' },
    { f: 'IFF (QRMP, first 2 months)', day: 13, every: 'month', optional: true },
    { f: 'GSTR-1 (quarterly, QRMP)', day: 13, every: 'quarter' },
    { f: 'GSTR-3B (monthly)', day: 20, every: 'month' },
    { f: 'PMT-06 tax payment (QRMP, first 2 months)', day: 25, every: 'month', optional: true },
    { f: 'GSTR-3B (quarterly, Kerala and other category X states)', day: 22, every: 'quarter' },
    { f: 'CMP-08 (composition)', day: 18, every: 'quarter' },
    { f: 'GSTR-7 (TDS) / GSTR-8 (TCS)', day: 10, every: 'month' },
    { f: 'GSTR-5 (non-resident)', day: 13, every: 'month' },
    { f: 'GSTR-4 (composition, yearly)', date: '06-30', every: 'year' },
    { f: 'GSTR-9 / 9C (annual return)', date: '12-31', every: 'year' }
  ],

  /* State codes for GSTIN and place of supply. */
  states: [['01','Jammu & Kashmir'],['02','Himachal Pradesh'],['03','Punjab'],['04','Chandigarh'],['05','Uttarakhand'],['06','Haryana'],['07','Delhi'],['08','Rajasthan'],['09','Uttar Pradesh'],['10','Bihar'],['11','Sikkim'],['12','Arunachal Pradesh'],['13','Nagaland'],['14','Manipur'],['15','Mizoram'],['16','Tripura'],['17','Meghalaya'],['18','Assam'],['19','West Bengal'],['20','Jharkhand'],['21','Odisha'],['22','Chhattisgarh'],['23','Madhya Pradesh'],['24','Gujarat'],['26','Dadra & Nagar Haveli and Daman & Diu'],['27','Maharashtra'],['29','Karnataka'],['30','Goa'],['31','Lakshadweep'],['32','Kerala'],['33','Tamil Nadu'],['34','Puducherry'],['35','Andaman & Nicobar'],['36','Telangana'],['37','Andhra Pradesh'],['38','Ladakh'],['97','Other Territory']],

  /* App unit -> GST unit quantity code (UQC) for the HSN summary. */
  uqc: { Nos: 'NOS', Pcs: 'PCS', Kg: 'KGS', Gm: 'GMS', Ltr: 'LTR', Mtr: 'MTR', Sqft: 'SQF', Sqm: 'SQM', Rft: 'OTH', Cft: 'OTH', Cum: 'CBM', Day: 'OTH', LS: 'OTH', Box: 'BOX', Pkt: 'PAC', Set: 'SET', Pair: 'PRS', Hrs: 'OTH', Job: 'OTH', Month: 'OTH' },

  /* Rule changes that matter to the app, newest first. app = what the app does about it. */
  changes: [
    { d: '2026-11-01', t: '57th GST Council notifications: retreaded tractor tyres 18% → 5%; delivery through e-commerce operators 5% (operator pays); hotels ≤ ₹7,500 and restaurants stay 5% but may take same-line ITC; new 5% option for EV transport and rental; new exemptions (psyllium seeds, coffee curing, sowing-seed storage, toll rights). GSTR-5 due date moved to 13th; GSTR-4 to 30 June.', app: 'Pick the new rate on the item. Rule book due dates updated.' },
    { d: '2026-02-01', t: 'Tobacco and pan masala move from 28% + compensation cess to 40% GST, with excise and health cess outside GST. Compensation cess ends, so the 28% rate is no longer used.', app: '28% kept only for old bills and marked "old".' },
    { d: '2026-01', t: 'GSTR-3B from the January 2026 period: late-payment interest is worked out by the portal in Table 5.1, and once IGST credit is used up, CGST and SGST credit can pay IGST in any order.', app: 'The app sets off IGST credit first, which still matches.' },
    { d: '2025-09-22', t: 'GST 2.0: main rates are now 5% and 18%, with 40% for luxury and sin goods. The 12% rate is gone and most 28% items moved to 18%.', app: '40% added; 12% marked "old".' },
    { d: '2025-07', t: 'GSTR-3B: values filled from GSTR-1/1A (Table 3.2 and liability) are locked. Correct mistakes through GSTR-1A before filing 3B. Returns more than 3 years past the due date can no longer be filed.', app: 'Check GSTR-1 in the app before filing.' },
    { d: '2025-05', t: 'GSTR-1 Table 12 (HSN) split into B2B and B2C tabs; HSN picked from the portal list.', app: 'GSTR-1 JSON already sends hsn_b2b and hsn_b2c.' },
    { d: '2024-08', t: 'B2CL limit cut from ₹2.5 lakh to ₹1 lakh.', app: 'GSTR-1 uses ₹1 lakh from August 2024.' }
  ]
};
