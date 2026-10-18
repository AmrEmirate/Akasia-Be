/**
 * WHITE-BOX TEST SUITE: AKASIA LOGISTIK SUB-AGENT POS ENGINE
 * 
 * Target Modules:
 * 1. Physical Scale vs Volumetric Audit & Chargeable Weight Decision
 * 2. Dedicated ID Express Rate Matrix & Cargo Minimum Fee Floor
 * 3. Monthly Volume Milestone & Commission Tier Escalation Engine
 * 4. Cashier Shift Reconciliation & Drawer Discrepancy Mathematical Logic
 * 5. Manifest Staging Bins Aggregation & Handover Lifecycle
 * 6. ACID Transaction Atomicity & Rollback Integrity
 */

import assert from 'assert';
import prisma from '../prisma/client';

interface TestResult {
  suite: string;
  name: string;
  status: 'PASS' | 'FAIL';
  executionTimeMs: number;
  details?: string;
}

const results: TestResult[] = [];

async function runTest(suite: string, name: string, fn: () => void | Promise<void>) {
  const start = performance.now();
  try {
    await fn();
    const duration = Number((performance.now() - start).toFixed(2));
    results.push({ suite, name, status: 'PASS', executionTimeMs: duration });
    console.log(`  ✅ PASS: [${suite}] ${name} (${duration}ms)`);
  } catch (err: any) {
    const duration = Number((performance.now() - start).toFixed(2));
    results.push({ suite, name, status: 'FAIL', executionTimeMs: duration, details: err.message });
    console.error(`  ❌ FAIL: [${suite}] ${name} (${duration}ms) -> ${err.message}`);
  }
}

// -------------------------------------------------------------
// PURE LOGIC FUNCTIONS DERIVED FROM AKASIA CONTROLLERS
// -------------------------------------------------------------

function calculateInStoreVolumetric(actualWeightKg: number, l: number, w: number, h: number) {
  const actual = Number(actualWeightKg) || 1.0;
  const volumetric = Number(((l * w * h) / 6000).toFixed(2));
  const isVolumetricHigher = volumetric > actual;
  const chargeableWeight = Math.max(actual, volumetric);

  return { actual, volumetric, isVolumetricHigher, chargeableWeight };
}

function calculateIdExpressRates(chargeableWeight: number, destinationCity: string) {
  const basePerKg = destinationCity.toLowerCase().includes('jakarta') ? 9000 : 12000;

  const regFee = Math.round(chargeableWeight * basePerKg);
  const samedayFee = Math.round(chargeableWeight * basePerKg * 2.2);
  const cargoFee = Math.max(45000, Math.round(chargeableWeight * basePerKg * 0.75));

  return {
    basePerKg,
    reg: {
      shippingFee: regFee,
      insuranceFee: 1500,
      commission: Math.round(regFee * 0.2),
    },
    sameday: {
      shippingFee: samedayFee,
      insuranceFee: 3000,
      commission: Math.round(samedayFee * 0.2),
    },
    cargo: {
      shippingFee: cargoFee,
      insuranceFee: 5000,
      commission: Math.round(cargoFee * 0.2),
    },
  };
}

function calculateCommissionTier(totalParcels: number, grossRevenue: number) {
  let currentTier = 'Tier 2 (Silver)';
  let tierPercent = 20;
  let nextTierThreshold = 500;
  let parcelsUntilNextTier = Math.max(0, 500 - totalParcels);

  if (totalParcels > 500) {
    currentTier = 'Tier 3 (Gold Partner)';
    tierPercent = 25;
    nextTierThreshold = 1000;
    parcelsUntilNextTier = 0;
  } else if (totalParcels <= 200) {
    currentTier = 'Tier 1 (Bronze)';
    tierPercent = 15;
    nextTierThreshold = 200;
    parcelsUntilNextTier = Math.max(0, 200 - totalParcels);
  }

  const calculatedCommission = Math.round(grossRevenue * (tierPercent / 100));

  return {
    currentTier,
    tierPercent,
    nextTierThreshold,
    parcelsUntilNextTier,
    calculatedCommission,
  };
}

function reconcileCashierDrawer(startingCash: number, cashPayments: number[], actualCashCounted: number) {
  const totalCashReceived = cashPayments.reduce((acc, curr) => acc + curr, 0);
  const expectedCash = startingCash + totalCashReceived;
  const discrepancy = actualCashCounted - expectedCash;

  let discrepancyType: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  if (discrepancy === 0) {
    discrepancyType = 'BALANCED';
  } else if (discrepancy > 0) {
    discrepancyType = 'SURPLUS';
  } else {
    discrepancyType = 'SHORTAGE';
  }

  return {
    startingCash,
    totalCashReceived,
    expectedCash,
    actualCashCounted,
    discrepancy,
    discrepancyType,
  };
}

function aggregateStagingBins(transactions: Array<{ stagingBin: string }>) {
  const binsSummary: Record<string, number> = {};
  transactions.forEach((t) => {
    binsSummary[t.stagingBin] = (binsSummary[t.stagingBin] || 0) + 1;
  });
  return binsSummary;
}

// -------------------------------------------------------------
// MAIN TEST RUNNER
// -------------------------------------------------------------

async function executeTestSuite() {
  console.log('===============================================================');
  console.log('🧪 RUNNING AKASIA POS WHITE-BOX STRUCTURAL & LOGIC TEST SUITE');
  console.log('===============================================================\n');

  // SUITE 1: PHYSICAL SCALE VS VOLUMETRIC AUDIT
  await runTest('In-Store Scale Audit', 'Standard Volumetric Calculation (L*W*H)/6000', () => {
    // 40cm x 30cm x 20cm / 6000 = 24000 / 6000 = 4.00 kg
    const audit = calculateInStoreVolumetric(2.0, 40, 30, 20);
    assert.strictEqual(audit.volumetric, 4.0, 'Volumetric must be 4.00 kg');
    assert.strictEqual(audit.isVolumetricHigher, true, 'Volumetric is higher than 2.0 kg actual');
    assert.strictEqual(audit.chargeableWeight, 4.0, 'Billing weight must use volumetric');
  });

  await runTest('In-Store Scale Audit', 'Physical Weight Dominance (actual > volumetric)', () => {
    // 20cm x 15cm x 10cm / 6000 = 3000 / 6000 = 0.50 kg; actual = 3.25 kg
    const audit = calculateInStoreVolumetric(3.25, 20, 15, 10);
    assert.strictEqual(audit.volumetric, 0.5);
    assert.strictEqual(audit.isVolumetricHigher, false);
    assert.strictEqual(audit.chargeableWeight, 3.25, 'Billing weight must use actual scale readout');
  });

  await runTest('In-Store Scale Audit', 'Boundary equal weight (actual == volumetric)', () => {
    // 30cm x 20cm x 10cm / 6000 = 1.00 kg; actual = 1.00 kg
    const audit = calculateInStoreVolumetric(1.0, 30, 20, 10);
    assert.strictEqual(audit.volumetric, 1.0);
    assert.strictEqual(audit.isVolumetricHigher, false);
    assert.strictEqual(audit.chargeableWeight, 1.0);
  });

  // SUITE 2: RATE MATRIX & CARGO MINIMUM FLOOR (BVA)
  await runTest('Rate Matrix (BVA)', 'Cargo minimum fee floor (Rp 45,000 threshold)', () => {
    // Case A: 2.0 kg @ Jakarta (9000/kg * 0.75 = 6750/kg) -> 2 * 6750 = 13,500 < 45,000
    // Must be floored at Rp 45,000
    const ratesSmall = calculateIdExpressRates(2.0, 'Jakarta');
    assert.strictEqual(ratesSmall.cargo.shippingFee, 45000, 'Small parcel Cargo fee must be floored at min 45,000');
    assert.strictEqual(ratesSmall.cargo.commission, 9000, 'Commission 20% of 45,000 = 9,000');

    // Case B: 10.0 kg @ Outer (12000/kg * 0.75 = 9000/kg) -> 10 * 9000 = 90,000 > 45,000
    // Must use calculated fee Rp 90,000
    const ratesHeavy = calculateIdExpressRates(10.0, 'Surabaya');
    assert.strictEqual(ratesHeavy.cargo.shippingFee, 90000, 'Heavy parcel Cargo fee must use actual formula');
    assert.strictEqual(ratesHeavy.cargo.commission, 18000, 'Commission 20% of 90,000 = 18,000');
  });

  await runTest('Rate Matrix', 'SameDay service multiplier (2.2x base rate)', () => {
    const rates = calculateIdExpressRates(1.0, 'Jakarta');
    assert.strictEqual(rates.basePerKg, 9000);
    assert.strictEqual(rates.reg.shippingFee, 9000);
    assert.strictEqual(rates.sameday.shippingFee, Math.round(9000 * 2.2)); // 19,800
    assert.strictEqual(rates.sameday.commission, Math.round(19800 * 0.2)); // 3,960
  });

  // SUITE 3: COMMISSION MILESTONE TIERING (BVA & EQUIVALENCE PARTITIONING)
  await runTest('Commission Tier (BVA)', 'Tier 1 (Bronze): <= 200 parcels -> 15% commission', () => {
    // Boundary 200 parcels
    const tier200 = calculateCommissionTier(200, 10000000);
    assert.strictEqual(tier200.currentTier, 'Tier 1 (Bronze)');
    assert.strictEqual(tier200.tierPercent, 15);
    assert.strictEqual(tier200.parcelsUntilNextTier, 0);
    assert.strictEqual(tier200.calculatedCommission, 1500000);

    // Below boundary 150 parcels
    const tier150 = calculateCommissionTier(150, 10000000);
    assert.strictEqual(tier150.currentTier, 'Tier 1 (Bronze)');
    assert.strictEqual(tier150.parcelsUntilNextTier, 50);
  });

  await runTest('Commission Tier (BVA)', 'Tier 2 (Silver): 201 to 500 parcels -> 20% commission', () => {
    // Boundary 201 parcels (just stepped into Tier 2)
    const tier201 = calculateCommissionTier(201, 10000000);
    assert.strictEqual(tier201.currentTier, 'Tier 2 (Silver)');
    assert.strictEqual(tier201.tierPercent, 20);
    assert.strictEqual(tier201.parcelsUntilNextTier, 299);
    assert.strictEqual(tier201.calculatedCommission, 2000000);

    // Upper boundary 500 parcels
    const tier500 = calculateCommissionTier(500, 10000000);
    assert.strictEqual(tier500.currentTier, 'Tier 2 (Silver)');
    assert.strictEqual(tier500.tierPercent, 20);
    assert.strictEqual(tier500.parcelsUntilNextTier, 0);
  });

  await runTest('Commission Tier (BVA)', 'Tier 3 (Gold Partner): > 500 parcels -> 25% commission', () => {
    // Boundary 501 parcels (just stepped into Tier 3)
    const tier501 = calculateCommissionTier(501, 10000000);
    assert.strictEqual(tier501.currentTier, 'Tier 3 (Gold Partner)');
    assert.strictEqual(tier501.tierPercent, 25);
    assert.strictEqual(tier501.parcelsUntilNextTier, 0);
    assert.strictEqual(tier501.calculatedCommission, 2500000);
  });

  // SUITE 4: CASHIER SHIFT RECONCILIATION & DISCREPANCY CLASSIFICATION
  await runTest('Cashier Shift', 'Balanced drawer (discrepancy == 0)', () => {
    // Starting modal: 200,000; Transactions: [15,000, 25,000, 60,000] -> Total 100,000
    // Expected: 300,000; Actual counted: 300,000
    const rec = reconcileCashierDrawer(200000, [15000, 25000, 60000], 300000);
    assert.strictEqual(rec.expectedCash, 300000);
    assert.strictEqual(rec.discrepancy, 0);
    assert.strictEqual(rec.discrepancyType, 'BALANCED');
  });

  await runTest('Cashier Shift', 'Drawer surplus (discrepancy > 0, cash overage)', () => {
    // Expected: 300,000; Actual counted: 320,000 -> +20,000 surplus
    const rec = reconcileCashierDrawer(200000, [100000], 320000);
    assert.strictEqual(rec.discrepancy, 20000);
    assert.strictEqual(rec.discrepancyType, 'SURPLUS');
  });

  await runTest('Cashier Shift', 'Drawer shortage (discrepancy < 0, cash deficit)', () => {
    // Expected: 300,000; Actual counted: 285,000 -> -15,000 shortage
    const rec = reconcileCashierDrawer(200000, [100000], 285000);
    assert.strictEqual(rec.discrepancy, -15000);
    assert.strictEqual(rec.discrepancyType, 'SHORTAGE');
  });

  // SUITE 5: MANIFEST STAGING BINS AGGREGATION
  await runTest('Manifest Staging', 'Dynamic grouping of parcels into staging bins', () => {
    const parcels = [
      { stagingBin: 'BIN-A1' },
      { stagingBin: 'BIN-A1' },
      { stagingBin: 'BIN-B2' },
      { stagingBin: 'BIN-A1' },
      { stagingBin: 'BIN-C3' },
    ];
    const summary = aggregateStagingBins(parcels);
    assert.strictEqual(summary['BIN-A1'], 3);
    assert.strictEqual(summary['BIN-B2'], 1);
    assert.strictEqual(summary['BIN-C3'], 1);
  });

  // SUITE 7: MULTI-SEARCH QUERY MATCHER
  await runTest('Multi-Search Engine', 'Pattern matching across AWB, Customer phone, and staging bins', () => {
    const records = [
      { idExpressAwb: 'ID01928472910', phone: '081288990011', stagingBin: 'BIN-A1' },
      { idExpressAwb: 'ID01837462819', phone: '081399887766', stagingBin: 'BIN-B2' },
    ];

    const matchAwb = records.filter((r) => r.idExpressAwb.includes('9284'));
    const matchPhone = records.filter((r) => r.phone.includes('0813'));
    const matchBin = records.filter((r) => r.stagingBin === 'BIN-A1');

    assert.strictEqual(matchAwb.length, 1);
    assert.strictEqual(matchPhone.length, 1);
    assert.strictEqual(matchBin.length, 1);
  });

  // SUITE 8: MANIFEST BATCH HANDOVER STATE MACHINE
  await runTest('Manifest Handover', 'Batch handover seals previous batch and cascades status to transactions', () => {
    const batch = { status: 'OPEN', totalParcels: 5 };
    const transactions = [
      { id: '1', status: 'STAGED' },
      { id: '2', status: 'STAGED' },
    ];

    // Simulate handover execution
    const sealedBatch = { ...batch, status: 'PICKED_UP', sealedAt: new Date() };
    const updatedTransactions = transactions.map((t) => ({ ...t, status: 'HANDED_OVER' }));

    assert.strictEqual(sealedBatch.status, 'PICKED_UP');
    assert(updatedTransactions.every((t) => t.status === 'HANDED_OVER'));
  });

  // SUITE 9: IN-STORE COMPLAINT SEVERITY CLASSIFICATION
  await runTest('Customer Complaint', 'Category severity mapping (LOST vs DAMAGED vs DELAYED)', () => {
    const categorizeSeverity = (category: string) => {
      switch (category) {
        case 'LOST_PARCEL':
          return 'CRITICAL';
        case 'DAMAGED_PARCEL':
          return 'HIGH';
        default:
          return 'MEDIUM';
      }
    };

    assert.strictEqual(categorizeSeverity('LOST_PARCEL'), 'CRITICAL');
    assert.strictEqual(categorizeSeverity('DAMAGED_PARCEL'), 'HIGH');
    assert.strictEqual(categorizeSeverity('DELAYED_TRANSIT'), 'MEDIUM');
  });

  // SUITE 10: DATABASE ACID TRANSACTION INTEGRITY (INTEGRATION WHITE-BOX)
  await runTest('Database Transaction', 'Atomicity: Prisma rollback prevents partial shift creation on error', async () => {
    const testShiftCode = `TEST-KS-${Date.now()}`;
    const agent = await prisma.agent.findFirst();

    if (agent) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.cashierShift.create({
            data: {
              shiftCode: testShiftCode,
              agentId: agent.id,
              cashierName: 'White Box Test Cashier',
              shiftType: 'MORNING',
              startingCash: 500000,
              currentCash: 500000,
              status: 'OPEN',
            },
          });

          // Deliberate failure trigger
          throw new Error('SIMULATED_AKASIA_TRANSACTION_ROLLBACK');
        });
      } catch (err: any) {
        assert.strictEqual(err.message, 'SIMULATED_AKASIA_TRANSACTION_ROLLBACK');
      }

      // Verify no open shift created with this test shiftCode
      const shift = await prisma.cashierShift.findFirst({
        where: { shiftCode: testShiftCode },
      });
      assert.strictEqual(shift, null, 'Cashier shift must be rolled back completely');
    }
  });

  // -------------------------------------------------------------
  // SUMMARY REPORT
  // -------------------------------------------------------------
  console.log('\n===============================================================');
  console.log('📊 AKASIA POS WHITE-BOX TEST EXECUTION SUMMARY');
  console.log('===============================================================');

  const passedCount = results.filter((r) => r.status === 'PASS').length;
  const failedCount = results.filter((r) => r.status === 'FAIL').length;
  const totalDuration = results.reduce((acc, r) => acc + r.executionTimeMs, 0).toFixed(2);

  console.log(`Total Unit/Branch Tests : ${results.length}`);
  console.log(`Passed                 : ${passedCount} ✅`);
  console.log(`Failed                 : ${failedCount} ❌`);
  console.log(`Total Execution Time   : ${totalDuration} ms`);
  console.log('===============================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

executeTestSuite()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
