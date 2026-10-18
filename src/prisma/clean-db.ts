import prisma from './client';

async function main() {
  console.log('🧹 [Pembersihan Database Akasia POS] Memulai penghapusan data transaksi & shift dummy...');

  // Delete transactions, shifts, complaints, and manifests
  const deletedComplaints = await prisma.complaintLog.deleteMany();
  const deletedSettlements = await prisma.commissionSettlement.deleteMany();
  const deletedTransactions = await prisma.transaction.deleteMany();
  const deletedBatches = await prisma.manifestBatch.deleteMany();
  const deletedShifts = await prisma.cashierShift.deleteMany();
  const deletedCustomers = await prisma.customer.deleteMany();
  const deletedAgents = await prisma.agent.deleteMany();

  console.log(`✓ Terhapus: ${deletedComplaints.count} Catatan Keluhan`);
  console.log(`✓ Terhapus: ${deletedSettlements.count} Riwayat Settlement`);
  console.log(`✓ Terhapus: ${deletedTransactions.count} Transaksi Booking POS`);
  console.log(`✓ Terhapus: ${deletedBatches.count} Manifest Batches`);
  console.log(`✓ Terhapus: ${deletedShifts.count} Cashier Shifts`);
  console.log(`✓ Terhapus: ${deletedCustomers.count} Customer Walk-in`);
  console.log(`✓ Terhapus: ${deletedAgents.count} Dummy Agents`);

  // Create clean master record for Official Gerai (0 balances)
  const agent = await prisma.agent.create({
    data: {
      agentId: 'AG-0418',
      branchName: 'Gerai Pusat Akasia Logistik',
      buildingName: 'Loket Counter POS Dedicated ID Express',
      picName: 'Supervisor Gerai',
      phone: '0812-0000-8888',
      cashDrawerBalance: 0.0,
      commissionBalance: 0.0,
      isActive: true,
    },
  });

  // Create initial empty Manifest Batch ready for new packages
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await prisma.manifestBatch.create({
    data: {
      manifestBatchId: `MNF-JKT04-${today}-001`,
      agentId: agent.id,
      status: 'OPEN',
      totalParcels: 0,
      totalWeightKg: 0.0,
    },
  });

  console.log(`✓ Terdaftar: Master Gerai Resmi [${agent.agentId}] (${agent.branchName})`);
  console.log(`✓ Terbuka: Manifest Batch Perdana [MNF-JKT04-${today}-001] (0 Koli)`);
  console.log('✨ [SUKSES] Database Akasia POS kini 100% BERSIH dari transaksi dummy & siap untuk Buka Shift Kasir perdana!');
}

main()
  .catch((e) => {
    console.error('❌ Gagal membersihkan database Akasia:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
