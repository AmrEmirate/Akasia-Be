import bcrypt from 'bcryptjs';
import prisma from './client';

async function main() {
  console.log('🌱 Seeding Akasia Logistik Sub-Agent POS database...');

  // Clean existing data
  await prisma.user.deleteMany();
  await prisma.complaintLog.deleteMany();
  await prisma.commissionSettlement.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.manifestBatch.deleteMany();
  await prisma.cashierShift.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.agent.deleteMany();

  // 1. Create Sub-Agent Gerai
  const agent = await prisma.agent.create({
    data: {
      agentId: 'AG-0418',
      branchName: 'Gerai Kuningan Tower 2',
      buildingName: 'Kuningan Tower 2, Lantai Dasar LG-09, Jl. HR Rasuna Said, Jakarta Selatan',
      picName: 'Budi Santoso',
      phone: '0811-2233-4455',
      cashDrawerBalance: 1450000.0,
      commissionBalance: 174600.0,
      isActive: true,
    },
  });

  const agent2 = await prisma.agent.create({
    data: {
      agentId: 'AG-0419',
      branchName: 'Gerai Sudirman Plaza',
      buildingName: 'Sudirman Plaza, Tower Indofood Lt. LG-02, Jakarta Pusat',
      picName: 'Dewi Lestari',
      phone: '0812-3344-5566',
      cashDrawerBalance: 850000.0,
      commissionBalance: 245000.0,
      isActive: true,
    },
  });

  // 2. Create Cashier Shift
  const shift = await prisma.cashierShift.create({
    data: {
      shiftCode: 'KS-0914',
      agentId: agent.id,
      cashierName: 'Budi S. (Shift Pagi)',
      shiftType: 'MORNING',
      startingCash: 500000.0,
      currentCash: 1450000.0,
      status: 'OPEN',
    },
  });

  // 3. Create Walk-in Customers
  const customer1 = await prisma.customer.create({
    data: {
      customerId: 'CUS-88219',
      fullName: 'Hendra',
      companyName: 'PT Mega Pratama',
      phone: '0812-8877-3321',
      address: 'Kuningan Tower 2 Lt. 14, Unit 1402',
    },
  });

  const customer2 = await prisma.customer.create({
    data: {
      customerId: 'CUS-88220',
      fullName: 'Maya Anggraini',
      companyName: 'Fintech Advisory Asia',
      phone: '0813-9988-1122',
      address: 'Kuningan Tower 2 Lt. 21, Unit 2105',
    },
  });

  // 4. Create Active Manifest Batch
  const manifest = await prisma.manifestBatch.create({
    data: {
      manifestBatchId: 'MNF-JKT04-20241028-003',
      agentId: agent.id,
      fleetDriverName: 'Rahmat (ID Express Fleet 04)',
      driverPhone: '0812-9988-7711',
      vehiclePlate: 'B 9482 UDF',
      status: 'OPEN',
      totalParcels: 47,
      totalWeightKg: 68.2,
    },
  });

  // 5. Create Sample Transactions
  const trx1 = await prisma.transaction.create({
    data: {
      transactionId: 'TRX-20241028-0042',
      agentId: agent.id,
      shiftId: shift.id,
      customerId: customer1.id,
      senderName: 'Hendra (PT Mega Pratama)',
      senderPhone: '0812-8877-3321',
      senderAddress: 'Kuningan Tower 2 Lt. 14, Jaksel',
      recipientName: 'Kresna Logistik Office',
      recipientPhone: '0817-2233-8899',
      recipientAddress: 'Jl. Pemuda No. 102, Rawamangun, Jaktim',
      destinationHub: 'HUB JKT-TIMUR',
      serviceLevel: 'ID Express Standard (REG)',
      actualWeightKg: 2.45,
      lengthCm: 30.0,
      widthCm: 20.0,
      heightCm: 15.0,
      volumetricWeightKg: 1.5,
      chargeableWeightKg: 2.45,
      isVolumetricHigher: false,
      shippingFee: 24000.0,
      insuranceFee: 1500.0,
      totalAmount: 25500.0,
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
      idExpressAwb: 'ID01928472910',
      manifestBatchId: manifest.id,
      stagingBin: 'BIN-A1',
      status: 'STAGED',
      subAgentCommission: 5100.0,
      printedCount: 1,
    },
  });

  const trx2 = await prisma.transaction.create({
    data: {
      transactionId: 'TRX-20241028-0043',
      agentId: agent.id,
      shiftId: shift.id,
      customerId: customer2.id,
      senderName: 'Maya Anggraini (Fintech Advisory)',
      senderPhone: '0813-9988-1122',
      senderAddress: 'Kuningan Tower 2 Lt. 21, Jaksel',
      recipientName: 'PT Sentra Medika Sejahtera',
      recipientPhone: '0819-3344-5566',
      recipientAddress: 'Jl. Pajajaran No. 88, Bogor Tengah, Kota Bogor',
      destinationHub: 'HUB BGR-01',
      serviceLevel: 'ID Express SameDay',
      actualWeightKg: 3.2,
      lengthCm: 45.0,
      widthCm: 35.0,
      heightCm: 25.0,
      volumetricWeightKg: 6.56,
      chargeableWeightKg: 6.56,
      isVolumetricHigher: true, // Volumetric Audit triggered
      shippingFee: 65000.0,
      insuranceFee: 3000.0,
      totalAmount: 68000.0,
      paymentMethod: 'QRIS',
      paymentStatus: 'PAID',
      idExpressAwb: 'ID01928472911',
      manifestBatchId: manifest.id,
      stagingBin: 'BIN-VOLUMETRIC-02',
      status: 'MANIFESTED',
      subAgentCommission: 13600.0,
      printedCount: 1,
    },
  });

  // 6. Commission Settlement Milestone
  await prisma.commissionSettlement.create({
    data: {
      settlementId: 'STL-202410-001',
      agentId: agent.id,
      periodMonth: '2024-10',
      totalVolumeParcels: 480,
      totalGrossRevenue: 11640000.0,
      tierCommissionPercent: 20.0,
      totalCommissionEarned: 2328000.0,
      status: 'CALCULATED',
    },
  });

  // 7. Complaint & CS Log
  await prisma.complaintLog.create({
    data: {
      transactionId: trx1.id,
      idExpressAwb: 'ID01928472910',
      customerPhone: '0812-8877-3321',
      reporterName: 'Hendra',
      issueCategory: 'GENERAL_INQUIRY',
      notes: 'Pelanggan menanyakan estimasi jam penjemputan armada batch ID Express sore ini.',
      resolution: 'Diinfokan bahwa armada ID Express Fleet 04 tiba pukul 16:30 WIB.',
      status: 'RESOLVED',
    },
  });

  // 8. Create Official System Users
  const defaultPasswordHash = bcrypt.hashSync('password123', 10);

  await prisma.user.create({
    data: {
      username: 'admin_pusat',
      fullName: 'Superadmin Akasia Sentral',
      email: 'admin@akasialogistik.co.id',
      phone: '0811-9988-7700',
      passwordHash: defaultPasswordHash,
      role: 'AKASIA_PUSAT',
      agentId: null,
      isActive: true,
    },
  });

  await prisma.user.create({
    data: {
      username: 'kasir_kuningan',
      fullName: 'Budi Santoso (Kasir Kuningan)',
      email: 'kuningan@akasialogistik.co.id',
      phone: '0811-2233-4455',
      passwordHash: defaultPasswordHash,
      role: 'SUB_AGENT',
      agentId: agent.id,
      isActive: true,
    },
  });

  await prisma.user.create({
    data: {
      username: 'kasir_sudirman',
      fullName: 'Dewi Lestari (Kasir Sudirman)',
      email: 'sudirman@akasialogistik.co.id',
      phone: '0812-3344-5566',
      passwordHash: defaultPasswordHash,
      role: 'SUB_AGENT',
      agentId: agent2.id,
      isActive: true,
    },
  });

  console.log('✅ Akasia Logistik database seeded successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding Akasia Logistik database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
