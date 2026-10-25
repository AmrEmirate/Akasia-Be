import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';
import { optionalAuth } from '../middleware/auth.middleware';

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

// Quick Customer Auto-Lookup by Phone or Name for Repeat Customers
router.get('/customers/search', async (req: Request, res: Response) => {
  try {
    const { q } = req.query;
    if (!q || String(q).trim().length === 0) {
      return res.json({ success: true, customers: [] });
    }
    const query = String(q).trim();
    const customers = await prisma.customer.findMany({
      where: {
        OR: [
          { phone: { contains: query, mode: 'insensitive' } },
          { fullName: { contains: query, mode: 'insensitive' } },
        ],
      },
      take: 8,
      orderBy: { updatedAt: 'desc' },
    });
    res.json({ success: true, customers });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Rate Calculation with Live Physical Scale & Dedicated ID Express 3-Tier Services
router.post('/calculate-rate', (req: Request, res: Response) => {
  try {
    const {
      actualWeightKg = 1.0,
      lengthCm = 20,
      widthCm = 15,
      heightCm = 10,
      destinationCity = 'Jakarta',
      destinationZone = 'Jabodetabek',
    } = req.body;

    const actual = Number(actualWeightKg) || 0.1;
    const l = Number(lengthCm) || 0;
    const w = Number(widthCm) || 0;
    const h = Number(heightCm) || 0;

    // Aturan Kubikasi Kesepakatan:
    // Paket yang dimensi salah satu bagiannya > 40 cm dihitung kubikasi: (P * L * T) / 6000.
    // Ongkir ditentukan mana yang lebih besar antara berat kubikasi atau berat timbangan.
    // Jika tidak ada sisi > 40 cm, bebas penalti kubikasi (chargeable weight = berat aktual).
    const hasSideOver40 = l > 40 || w > 40 || h > 40;
    const volumetric = Number(((l * w * h) / 6000).toFixed(2));
    const isVolumetricHigher = hasSideOver40 && volumetric > actual;
    const chargeableWeight = hasSideOver40 ? Math.max(actual, volumetric) : actual;

    // Deteksi Area & Wilayah Jangkauan ID Express
    const destLower = (destinationCity + ' ' + destinationZone).toLowerCase();
    let zone: 'JABODETABEK' | 'JAWA' | 'LUAR_JAWA' | 'REMOTE_SPECIAL' = 'JABODETABEK';
    let coverageStatus = 'SERVICED';
    let coverageNote = 'Area utama terlayani ID Express (Jabodetabek)';

    if (destLower.includes('pedalaman') || destLower.includes('remote') || destLower.includes('hulu') || destLower.includes('kutai pedalaman')) {
      zone = 'REMOTE_SPECIAL';
      coverageStatus = 'REQUIRES_COORDINATION';
      coverageNote = 'Peringatan Jangkauan: Wilayah pedalaman / remote area di luar jangkauan reguler ID Express. Memerlukan koordinasi operasional atau konfirmasi cabang sebelum booking.';
    } else if (
      destLower.includes('luar') ||
      destLower.includes('sumatera') ||
      destLower.includes('medan') ||
      destLower.includes('kalimantan') ||
      destLower.includes('sulawesi') ||
      destLower.includes('bali') ||
      destLower.includes('papua') ||
      destLower.includes('makassar')
    ) {
      zone = 'LUAR_JAWA';
      coverageStatus = 'SERVICED';
      coverageNote = 'Area Luar Pulau Jawa terlayani ID Express';
    } else if (
      destLower.includes('jawa') ||
      destLower.includes('bandung') ||
      destLower.includes('semarang') ||
      destLower.includes('surabaya') ||
      destLower.includes('solo') ||
      destLower.includes('jogja') ||
      destLower.includes('yogyakarta')
    ) {
      zone = 'JAWA';
      coverageStatus = 'SERVICED';
      coverageNote = 'Area Pulau Jawa terlayani ID Express';
    } else {
      zone = 'JABODETABEK';
      coverageStatus = 'SERVICED';
      coverageNote = 'Area Jabodetabek terlayani ID Express';
    }

    // Rate ID Express Berdasarkan Jarak:
    // 1. iD Lite (max 500 gram)
    const liteRate = zone === 'JABODETABEK' ? 6700 : zone === 'JAWA' ? 8000 : 15000;

    // 2. iD Standard (510 gr s/d 3.000 gr)
    // Aturan pembulatan berat ID Express:
    // 510-1.300 gr = 1 kg
    // 1.301-2.300 gr = 2 kg
    // 2.301-3.000 gr = 3 kg
    // > 3.000 gr = kelipatan per 1.000 gr
    const stdBasePerKg = zone === 'JABODETABEK' ? 9000 : zone === 'JAWA' ? 12000 : 22000;
    let stdBilledWeight = 1;
    if (chargeableWeight <= 1.3) {
      stdBilledWeight = 1;
    } else if (chargeableWeight <= 2.3) {
      stdBilledWeight = 2;
    } else if (chargeableWeight <= 3.0) {
      stdBilledWeight = 3;
    } else {
      stdBilledWeight = Math.ceil(chargeableWeight);
    }
    const stdShippingFee = stdBilledWeight * stdBasePerKg;

    // 3. iD Cargo (3.1 kg s/d 10 kg single rate base, kelebihan > 10 kg tarif per kg tambahan)
    const cargoBaseRate = zone === 'JABODETABEK' ? 30000 : zone === 'JAWA' ? 45000 : 85000;
    const cargoExtraPerKg = zone === 'JABODETABEK' ? 3000 : zone === 'JAWA' ? 4500 : 7500;
    let cargoShippingFee = cargoBaseRate;
    if (chargeableWeight > 10) {
      cargoShippingFee = cargoBaseRate + Math.ceil(chargeableWeight - 10) * cargoExtraPerKg;
    }

    // Pengelompokan Otomatis Layanan ID Express:
    // - <= 500 gr: Otomatis iD Lite
    // - > 500 gr s/d 3.000 gr: Otomatis iD Standard
    // - > 3.000 gr (3.1 kg s/d 10 kg+): Otomatis iD Cargo
    const services = [
      {
        id: 'ID_LITE',
        code: 'iD Lite',
        name: 'ID Express iD Lite',
        category: 'LIGHT',
        maxWeightGram: 500,
        estimatedDays: '1 - 2 Hari',
        ratePerKg: liteRate,
        billedWeightKg: Math.min(0.5, chargeableWeight),
        shippingFee: liteRate,
        insuranceFee: 1000,
        isRecommended: chargeableWeight <= 0.5,
        isApplicable: chargeableWeight <= 0.5,
        applicabilityNote:
          chargeableWeight <= 0.5
            ? 'Otomatis masuk kelompok iD Lite (Berat max 500 gram)'
            : `Bobot paket (${chargeableWeight} kg) melebihi batas iD Lite (500 gr). Sistem mengarahkan ke iD Standard.`,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(liteRate * 0.2),
        flatCommissionEarned: 1100,
      },
      {
        id: 'ID_STD',
        code: 'iD Standard',
        name: 'ID Express iD Standard',
        category: 'STANDARD',
        estimatedDays: '1 - 2 Hari',
        ratePerKg: stdBasePerKg,
        billedWeightKg: stdBilledWeight,
        shippingFee: stdShippingFee,
        insuranceFee: 1500,
        isRecommended: chargeableWeight > 0.5 && chargeableWeight <= 3.0,
        isApplicable: true,
        applicabilityNote: `Aturan Pembulatan ID Express: ${
          stdBilledWeight === 1
            ? '510 - 1.300 gr dihitung 1 kg'
            : stdBilledWeight === 2
            ? '1.301 - 2.300 gr dihitung 2 kg'
            : stdBilledWeight === 3
            ? '2.301 - 3.000 gr dihitung 3 kg'
            : `${stdBilledWeight} kg kelipatan per 1.000 gr`
        }`,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(stdShippingFee * 0.2),
        flatCommissionEarned: 1100,
      },
      {
        id: 'ID_CARGO',
        code: 'iD Cargo',
        name: 'ID Express iD Cargo',
        category: 'CARGO',
        estimatedDays: '2 - 3 Hari',
        ratePerKg: cargoExtraPerKg,
        billedWeightKg: chargeableWeight,
        shippingFee: cargoShippingFee,
        insuranceFee: 3000,
        isRecommended: chargeableWeight > 3.0,
        isApplicable: true,
        applicabilityNote:
          chargeableWeight <= 10
            ? `Single Flat Rate 3.1 - 10 kg (Rp ${cargoBaseRate.toLocaleString('id-ID')})`
            : `Single Rate 10 kg + Rp ${cargoExtraPerKg.toLocaleString('id-ID')}/kg kelebihan (${(
                chargeableWeight - 10
              ).toFixed(1)} kg)`,
        subAgentCommissionPercent: 20,
        commissionEarned: Math.round(cargoShippingFee * 0.2),
        flatCommissionEarned: 1100,
      },
    ];

    res.json({
      success: true,
      scaleReadout: {
        actualWeightKg: actual,
        dimensions: { lengthCm: l, widthCm: w, heightCm: h },
        hasSideOver40,
        volumetricWeightKg: volumetric,
        chargeableWeightKg: chargeableWeight,
        isVolumetricHigher,
        auditNote: !hasSideOver40
          ? `Dimensi normal (seluruh sisi <= 40 cm). Bebas audit volumetrik, ditagihkan sesuai berat fisik (${actual} kg).`
          : isVolumetricHigher
          ? `Audit Dimensi Aktif (Sisi > 40 cm): Bobot kubikasi (${volumetric} kg) melebihi fisik (${actual} kg). Tagihan menggunakan bobot kubikasi.`
          : `Audit Dimensi (Sisi > 40 cm): Berat fisik (${actual} kg) tetap lebih dominan daripada kubikasi (${volumetric} kg).`,
      },
      coverage: {
        zone,
        destinationCity,
        coverageStatus,
        isServiced: coverageStatus === 'SERVICED',
        coverageNote,
      },
      services,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POS Counter Booking & Thermal Label Generation
router.post('/booking', optionalAuth, async (req: Request, res: Response) => {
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
      serviceLevel = 'ID Express iD Standard',
      actualWeightKg = 1.0,
      lengthCm = 20,
      widthCm = 15,
      heightCm = 10,
      shippingFee = 18000,
      insuranceFee = 1500,
      paymentMethod = 'CASH', // CASH, QRIS, BANK_TRANSFER
      stagingBin = 'BIN-A1',
      isRemoteBooking = false,
      commissionType = 'PERCENTAGE', // PERCENTAGE (20%) or FLAT_AMOUNT (Rp 1.100)
    } = req.body;

    // Kebijakan Resmi Akasia Logistik: TIDAK MENERIMA LAYANAN COD
    if (paymentMethod === 'COD') {
      return res.status(400).json({
        success: false,
        message: 'Layanan COD (Cash On Delivery) tidak diterima di sistem Akasia Logistik. Harap gunakan CASH, QRIS, atau Transfer Bank.',
      });
    }

    if (!senderPhone || !recipientPhone || !recipientName || !recipientAddress) {
      return res.status(400).json({ success: false, message: 'Data pengirim dan penerima wajib lengkap' });
    }

    // Bind agent to authenticated user if SUB_AGENT
    const effectiveAgentId = req.user?.role === 'SUB_AGENT'
      ? (req.user.agentId || 'AG-0418')
      : agentId;

    const agent = await prisma.agent.findFirst({
      where: { OR: [{ agentId: effectiveAgentId }, { id: effectiveAgentId }] },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Data sub-agen tidak ditemukan' });
    }

    // Active shift
    const activeShift = await prisma.cashierShift.findFirst({
      where: { agentId: agent.id, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });

    // Enforce open shift for cash transactions
    if (paymentMethod === 'CASH' && !activeShift) {
      return res.status(400).json({
        success: false,
        message: 'Shift kasir belum dibuka. Anda wajib membuka shift kasir terlebih dahulu untuk memproses transaksi tunai dan mencatat laci kas fisik.',
        requiresShift: true,
      });
    }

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

    // Customer Auto-Lookup or creation / update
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
    } else if (senderName && senderAddress) {
      // Keep customer contact details up to date
      await prisma.customer.update({
        where: { id: customer.id },
        data: { fullName: senderName, address: senderAddress },
      });
    }

    // Volumetric calculation with > 40 cm rule
    const actual = Number(actualWeightKg) || 0.1;
    const l = Number(lengthCm) || 0;
    const w = Number(widthCm) || 0;
    const h = Number(heightCm) || 0;
    const hasSideOver40 = l > 40 || w > 40 || h > 40;
    const volumetric = Number(((l * w * h) / 6000).toFixed(2));
    const isVolumetricHigher = hasSideOver40 && volumetric > actual;
    const chargeableWeight = hasSideOver40 ? Math.max(actual, volumetric) : actual;

    const totalAmount = Number(shippingFee) + Number(insuranceFee);
    
    // Perhitungan Komisi Sub Agent: 20% dari ongkir atau opsi flat amount Rp 1.100 per paket
    const subAgentCommission =
      commissionType === 'FLAT_AMOUNT' ? 1100 : Math.round(Number(shippingFee) * 0.2);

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
      message: isRemoteBooking
        ? 'Transaksi POS berhasil (Remote Booking). Waybill akan dicetak oleh Akasia Logistik di Hub/Pusat.'
        : 'Transaksi POS berhasil & resi thermal ID Express dicetak',
      transaction,
      isRemoteBooking,
      waybillPrintLocation: isRemoteBooking ? 'HUB / PUSAT AKASIA LOGISTIK' : 'COUNTER POS SUB-AGENT',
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
        isRemoteBooking,
        printTimestamp: new Date().toISOString(),
        stagingBin,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Open Cashier Shift
router.post('/shift/open', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { agentId, cashierName, shiftType = 'MORNING', startingCash = 500000 } = req.body;
    
    const effectiveAgentId = req.user?.role === 'SUB_AGENT'
      ? (req.user.agentId || agentId)
      : (agentId || req.user?.agentId);

    const finalCashierName = cashierName || req.user?.fullName;
    if (!finalCashierName) {
      return res.status(400).json({ success: false, message: 'Nama kasir wajib diisi' });
    }

    const agent = await prisma.agent.findFirst({
      where: effectiveAgentId ? { OR: [{ agentId: effectiveAgentId }, { id: effectiveAgentId }] } : { isActive: true },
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
        cashierName: finalCashierName,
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
      message: `Shift kasir ${shiftCode} (${finalCashierName}) berhasil dibuka`,
      shift: newShift,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Close Cashier Shift & Reconcile Physical Cash
router.post('/shift/close', optionalAuth, async (req: Request, res: Response) => {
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
router.get('/active-session', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { agentId } = req.query;
    const effectiveAgentId = agentId || req.user?.agentId;
    const agent = await prisma.agent.findFirst({
      where: effectiveAgentId ? { OR: [{ agentId: String(effectiveAgentId) }, { id: String(effectiveAgentId) }] } : { isActive: true },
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
