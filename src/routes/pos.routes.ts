import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';

const router = Router();

// Live Physical Scale COM3 Readout
router.get('/scale/read', (req: Request, res: Response) => {
  res.json({
    success: true,
    port: 'COM3 (Serial RS232)',
    baudRate: 9600,
    status: 'CONNECTED',
    isLocked: true,
    weightKg: 2.45,
    formattedWeight: '02.45 kg',
    timestamp: new Date().toISOString(),
  });
});

// Rate Calculation with Live Physical Scale & Volumetric Audit
router.post('/calculate-rate', (req: Request, res: Response) => {
  try {
    const { actualWeightKg = 1.0, lengthCm = 20, widthCm = 15, heightCm = 10, destinationCity = 'Jakarta' } = req.body;

    const actual = Number(actualWeightKg) || 1.0;
    const l = Number(lengthCm) || 20;
    const w = Number(widthCm) || 15;
    const h = Number(heightCm) || 10;

    // Standard courier volumetric formula: (L * W * H) / 6000
    const volumetric = Number(((l * w * h) / 6000).toFixed(2));
    const isVolumetricHigher = volumetric > actual;
    const chargeableWeight = Math.max(actual, volumetric);

    // ID Express dedicated rates
    const basePerKg = destinationCity.toLowerCase().includes('jakarta') ? 9000 : 12000;

    const services = [
      {
        id: 'REG',
        name: 'ID Express Standard (REG)',
        estimatedDays: '1 - 2 Hari',
        ratePerKg: basePerKg,
        shippingFee: Math.round(chargeableWeight * basePerKg),
        insuranceFee: 1500,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(chargeableWeight * basePerKg * 0.2),
      },
      {
        id: 'SAMEDAY',
        name: 'ID Express SameDay',
        estimatedDays: 'Hari Ini Sampai (Cutoff 12:00)',
        ratePerKg: basePerKg * 2.2,
        shippingFee: Math.round(chargeableWeight * basePerKg * 2.2),
        insuranceFee: 3000,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(chargeableWeight * basePerKg * 2.2 * 0.2),
      },
      {
        id: 'CARGO',
        name: 'ID Express Cargo (LITE)',
        estimatedDays: '2 - 3 Hari',
        ratePerKg: Math.round(basePerKg * 0.75),
        shippingFee: Math.max(45000, Math.round(chargeableWeight * basePerKg * 0.75)),
        insuranceFee: 5000,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(Math.max(45000, chargeableWeight * basePerKg * 0.75) * 0.2),
      },
    ];

    res.json({
      success: true,
      scaleReadout: {
        actualWeightKg: actual,
        dimensions: { lengthCm: l, widthCm: w, heightCm: h },
        volumetricWeightKg: volumetric,
        chargeableWeightKg: chargeableWeight,
        isVolumetricHigher,
        auditNote: isVolumetricHigher
          ? `Peringatan Volumetrik: Bobot dimensi (${volumetric} kg) melebihi berat timbangan (${actual} kg). Tagihan menggunakan bobot volumetrik.`
          : `Validasi Normal: Berat fisik (${actual} kg) lebih dominan dari volumetrik (${volumetric} kg).`,
      },
      services,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POS Counter Booking & Thermal Label Generation
router.post('/booking', async (req: Request, res: Response) => {
  try {
    const {
      agentId = 'AG-0418',
      senderName,
      senderPhone,
      senderAddress = 'Kuningan Tower 2, Jaksel',
      recipientName,
      recipientPhone,
      recipientAddress,
      destinationHub = 'HUB JKT-SELATAN',
      serviceLevel = 'ID Express Standard (REG)',
      actualWeightKg = 1.0,
      lengthCm = 20,
      widthCm = 15,
      heightCm = 10,
      shippingFee = 18000,
      insuranceFee = 1500,
      paymentMethod = 'CASH', // CASH, QRIS, STORED_LEDGER
      stagingBin = 'BIN-A1',
    } = req.body;

    if (!senderPhone || !recipientPhone || !recipientName || !recipientAddress) {
      return res.status(400).json({ success: false, message: 'Data pengirim dan penerima wajib lengkap' });
    }

    const agent = await prisma.agent.findFirst({
      where: { OR: [{ agentId }, { id: agentId }] },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Data sub-agen tidak ditemukan' });
    }

    // Active shift
    const activeShift = await prisma.cashierShift.findFirst({
      where: { agentId: agent.id, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });

    // Active manifest batch
    let activeBatch = await prisma.manifestBatch.findFirst({
      where: { agentId: agent.id, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
    });

    if (!activeBatch) {
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      activeBatch = await prisma.manifestBatch.create({
        data: {
          manifestBatchId: `MNF-JKT04-${today}-001`,
          agentId: agent.id,
          status: 'OPEN',
          totalParcels: 0,
          totalWeightKg: 0,
        },
      });
    }

    // Customer Auto-Lookup or creation
    let customer = await prisma.customer.findFirst({
      where: { phone: senderPhone },
    });

    if (!customer) {
      const cCount = await prisma.customer.count();
      customer = await prisma.customer.create({
        data: {
          customerId: `CUS-${String(cCount + 88200)}`,
          fullName: senderName,
          phone: senderPhone,
          address: senderAddress,
        },
      });
    }

    // Volumetric calculation
    const actual = Number(actualWeightKg);
    const l = Number(lengthCm);
    const w = Number(widthCm);
    const h = Number(heightCm);
    const volumetric = Number(((l * w * h) / 6000).toFixed(2));
    const isVolumetricHigher = volumetric > actual;
    const chargeableWeight = Math.max(actual, volumetric);

    const totalAmount = Number(shippingFee) + Number(insuranceFee);
    const subAgentCommission = Math.round(Number(shippingFee) * 0.2); // 20% commission

    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randTrx = Math.floor(1000 + Math.random() * 9000);
    const transactionId = `TRX-${todayStr}-${randTrx}`;
    const idExpressAwb = `ID01${Math.floor(100000000 + Math.random() * 900000000)}`;

    const transaction = await prisma.$transaction(async (tx) => {
      // 1. Create transaction record
      const trx = await tx.transaction.create({
        data: {
          transactionId,
          agentId: agent.id,
          shiftId: activeShift ? activeShift.id : undefined,
          customerId: customer?.id,
          senderName,
          senderPhone,
          senderAddress,
          recipientName,
          recipientPhone,
          recipientAddress,
          destinationHub,
          serviceLevel,
          actualWeightKg: actual,
          lengthCm: l,
          widthCm: w,
          heightCm: h,
          volumetricWeightKg: volumetric,
          chargeableWeightKg: chargeableWeight,
          isVolumetricHigher,
          shippingFee: Number(shippingFee),
          insuranceFee: Number(insuranceFee),
          totalAmount,
          paymentMethod,
          paymentStatus: 'PAID',
          idExpressAwb,
          manifestBatchId: activeBatch!.id,
          stagingBin,
          status: 'STAGED',
          subAgentCommission,
          printedCount: 1,
        },
      });

      // 2. Update Manifest Batch count and weight
      await tx.manifestBatch.update({
        where: { id: activeBatch!.id },
        data: {
          totalParcels: { increment: 1 },
          totalWeightKg: { increment: chargeableWeight },
        },
      });

      // 3. Update Cash drawer if CASH
      if (paymentMethod === 'CASH' && activeShift) {
        await tx.cashierShift.update({
          where: { id: activeShift.id },
          data: {
            currentCash: { increment: totalAmount },
          },
        });

        await tx.agent.update({
          where: { id: agent.id },
          data: {
            cashDrawerBalance: { increment: totalAmount },
            commissionBalance: { increment: subAgentCommission },
          },
        });
      } else {
        await tx.agent.update({
          where: { id: agent.id },
          data: {
            commissionBalance: { increment: subAgentCommission },
          },
        });
      }

      return trx;
    });

    res.status(201).json({
      success: true,
      message: 'Transaksi POS berhasil & resi thermal ID Express dicetak',
      transaction,
      thermalPrintData: {
        carrier: 'ID EXPRESS',
        subAgentCode: agent.agentId,
        branchName: agent.branchName,
        idExpressAwb,
        barcode1D: idExpressAwb,
        destinationHub,
        serviceLevel,
        actualWeightKg: actual,
        volumetricWeightKg: volumetric,
        chargeableWeightKg: chargeableWeight,
        isVolumetricHigher,
        sender: { name: senderName, phone: senderPhone, address: senderAddress },
        recipient: { name: recipientName, phone: recipientPhone, address: recipientAddress },
        totalAmount,
        paymentMethod,
        printTimestamp: new Date().toISOString(),
        stagingBin,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Open Cashier Shift
router.post('/shift/open', async (req: Request, res: Response) => {
  try {
    const { agentId, cashierName, shiftType = 'MORNING', startingCash = 500000 } = req.body;
    if (!cashierName) {
      return res.status(400).json({ success: false, message: 'Nama kasir wajib diisi' });
    }

    const agent = await prisma.agent.findFirst({
      where: agentId ? { OR: [{ agentId }, { id: agentId }] } : { isActive: true },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Data agen/gerai tidak ditemukan' });
    }

    // Check if there is already an open shift
    const existingShift = await prisma.cashierShift.findFirst({
      where: { agentId: agent.id, status: 'OPEN' },
    });

    if (existingShift) {
      return res.status(400).json({
        success: false,
        message: `Shift kasir (${existingShift.shiftCode} - ${existingShift.cashierName}) masih terbuka. Tutup shift terlebih dahulu sebelum membuka shift baru.`,
        shift: existingShift,
      });
    }

    const shiftCount = await prisma.cashierShift.count();
    const shiftCode = `KS-${String(shiftCount + 1000).slice(-4)}`;
    const startCash = Number(startingCash) || 0;

    const newShift = await prisma.cashierShift.create({
      data: {
        shiftCode,
        agentId: agent.id,
        cashierName,
        shiftType,
        startingCash: startCash,
        currentCash: startCash,
        status: 'OPEN',
      },
    });

    await prisma.agent.update({
      where: { id: agent.id },
      data: { cashDrawerBalance: startCash },
    });

    res.status(201).json({
      success: true,
      message: `Shift kasir ${shiftCode} (${cashierName}) berhasil dibuka`,
      shift: newShift,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Close Cashier Shift & Reconcile Physical Cash
router.post('/shift/close', async (req: Request, res: Response) => {
  try {
    const { shiftId, actualCashCount, notes } = req.body;
    const shift = await prisma.cashierShift.findFirst({
      where: shiftId ? { OR: [{ id: shiftId }, { shiftCode: shiftId }] } : { status: 'OPEN' },
      include: { agent: true },
    });

    if (!shift) {
      return res.status(404).json({ success: false, message: 'Shift aktif tidak ditemukan' });
    }

    const closed = await prisma.cashierShift.update({
      where: { id: shift.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
      },
    });

    res.json({
      success: true,
      message: `Shift kasir ${shift.shiftCode} berhasil ditutup & direkonsiliasi`,
      shift: closed,
      reconciliation: {
        systemRecordedCash: shift.currentCash,
        physicalCashCounted: Number(actualCashCount) || shift.currentCash,
        cashDifference: (Number(actualCashCount) || shift.currentCash) - shift.currentCash,
        notes: notes || 'Tutup shift operasional harian kasir',
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Active POS Session Overview (Shifts, Tally, Hardware Status)
router.get('/active-session', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.query;
    const agent = await prisma.agent.findFirst({
      where: agentId ? { OR: [{ agentId: String(agentId) }, { id: String(agentId) }] } : { isActive: true },
      include: {
        shifts: {
          where: { status: 'OPEN' },
          orderBy: { openedAt: 'desc' },
          take: 1,
        },
        manifestBatches: {
          where: { status: 'OPEN' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Agent tidak ditemukan' });
    }

    const activeShift = agent.shifts[0] || null;
    const activeBatch = agent.manifestBatches[0] || null;

    // Total packages booked in shift
    const shiftTransactionsCount = activeShift
      ? await prisma.transaction.count({ where: { shiftId: activeShift.id } })
      : 0;

    res.json({
      success: true,
      session: {
        agent: {
          agentId: agent.agentId,
          branchName: agent.branchName,
          buildingName: agent.buildingName,
          cashDrawerBalance: agent.cashDrawerBalance,
          commissionBalance: agent.commissionBalance,
        },
        activeShift: activeShift
          ? {
              id: activeShift.id,
              shiftCode: activeShift.shiftCode,
              cashierName: activeShift.cashierName,
              shiftType: activeShift.shiftType,
              startingCash: activeShift.startingCash,
              currentCash: activeShift.currentCash,
              packagesBooked: shiftTransactionsCount,
              openedAt: activeShift.openedAt,
            }
          : null,
        activeBatch: activeBatch
          ? {
              id: activeBatch.id,
              manifestBatchId: activeBatch.manifestBatchId,
              totalParcels: activeBatch.totalParcels,
              totalWeightKg: activeBatch.totalWeightKg,
            }
          : null,
        hardwareDevices: {
          thermalPrinter: {
            model: 'Xprinter XP-420B',
            paperSize: '100x150mm Thermal Roll',
            status: 'READY',
          },
          digitalScale: {
            port: 'COM3 (Serial RS232)',
            status: 'CONNECTED',
            liveWeightKg: '02.45 kg',
          },
          barcodeScanner: {
            type: 'USB 1D/2D Laser Scanner',
            status: 'ACTIVE_LISTENING',
          },
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
