// Demo data for the Machine page (design only), following the machine spreadsheet.
// condition: new | used. type: one of MACHINE_TYPES. cost and frpValue are in RM.
// The backend team will replace this with real data.
export const MACHINE_TYPES = ['lightingTower', 'genset', 'roller', 'forklift', 'airCompressor']

export const DEMO_MACHINES = [
  { id: 'M-1001', supplier: 'UMW', condition: 'new', cost: 75000, tesNo: 'TES0001', unitNo: 'TES-G45-001', frpValue: 25000, type: 'lightingTower', brand: 'Yanmar', model: 'YDG300', engineNo: '25457', serialNo: 'A216453' },
  { id: 'M-1002', supplier: 'UMW', condition: 'used', cost: 42000, tesNo: 'TES0002', unitNo: 'TES-FD-200-001', frpValue: 18000, type: 'genset', brand: 'Denyo', model: 'DCA-200', engineNo: '31877', serialNo: 'D550912' },
  { id: 'M-1003', supplier: 'Mega Jaya Machinery', condition: 'new', cost: 68500, tesNo: 'TES0003', unitNo: 'TES-FG-50', frpValue: 30000, type: 'forklift', brand: 'Toyota', model: '8FG25', engineNo: '4Y-77812', serialNo: 'FG2504417' },
  { id: 'M-1004', supplier: 'Mega Jaya Machinery', condition: 'used', cost: 38000, tesNo: 'TES0004', unitNo: 'TES-FE-15', frpValue: 15000, type: 'forklift', brand: 'Toyota', model: '8FBE15', engineNo: '', serialNo: 'FBE1500873' },
  { id: 'M-1005', supplier: 'Delta Equipment Sdn Bhd', condition: 'new', cost: 92000, tesNo: 'TES0005', unitNo: 'TES-R-001', frpValue: 40000, type: 'roller', brand: 'Sakai', model: 'SV512D', engineNo: 'K-120456', serialNo: 'SV5-10233' },
  { id: 'M-1006', supplier: 'Delta Equipment Sdn Bhd', condition: 'used', cost: 55000, tesNo: 'TES0006', unitNo: 'TES-R-002', frpValue: 22000, type: 'roller', brand: 'Dynapac', model: 'CA250D', engineNo: 'C-88120', serialNo: '' },
  { id: 'M-1007', supplier: 'UMW', condition: 'new', cost: 48000, tesNo: 'TES0007', unitNo: 'TES-AC-185-001', frpValue: 20000, type: 'airCompressor', brand: 'Airman', model: 'PDS185S', engineNo: '40221', serialNo: 'P18-55120' },
  { id: 'M-1008', supplier: 'Kuasa Jaya Enterprise', condition: 'used', cost: 26500, tesNo: 'TES0008', unitNo: 'TES-AC-185-002', frpValue: 9000, type: 'airCompressor', brand: 'Atlas Copco', model: 'XAS 97', engineNo: '', serialNo: 'APF-237781' },
  { id: 'M-1009', supplier: 'Kuasa Jaya Enterprise', condition: 'new', cost: 71000, tesNo: 'TES0009', unitNo: 'TES-G45-002', frpValue: 26000, type: 'lightingTower', brand: 'Yanmar', model: 'YDG300', engineNo: '25611', serialNo: 'A216590' },
  { id: 'M-1010', supplier: 'UMW', condition: 'new', cost: 58000, tesNo: 'TES0010', unitNo: 'TES-G60-001', frpValue: 24000, type: 'genset', brand: 'Denyo', model: 'DCA-60', engineNo: '32904', serialNo: 'D561230' },
  { id: 'M-1011', supplier: 'Mega Jaya Machinery', condition: 'used', cost: 33000, tesNo: 'TES0011', unitNo: 'TES-FD-30', frpValue: 12000, type: 'forklift', brand: 'Komatsu', model: 'FD30T-17', engineNo: '4D94-1123', serialNo: '' },
  { id: 'M-1012', supplier: 'Delta Equipment Sdn Bhd', condition: 'new', cost: 64000, tesNo: 'TES0012', unitNo: 'TES-G45-003', frpValue: 25000, type: 'lightingTower', brand: 'Yanmar', model: 'YDG300', engineNo: '25780', serialNo: 'A216712' },
  { id: 'M-1013', supplier: 'UMW', condition: 'used', cost: 29500, tesNo: 'TES0013', unitNo: 'TES-G20-001', frpValue: 11000, type: 'genset', brand: 'Perkins', model: '404D-22G', engineNo: 'GN-55102', serialNo: 'PK-90021' },
  { id: 'M-1014', supplier: 'Kuasa Jaya Enterprise', condition: 'new', cost: 87500, tesNo: 'TES0014', unitNo: 'TES-R-003', frpValue: 38000, type: 'roller', brand: 'Sakai', model: 'SV414D', engineNo: 'K-121003', serialNo: 'SV4-20871' },
]
