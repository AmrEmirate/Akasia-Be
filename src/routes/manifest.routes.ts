import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';
import { optionalAuth } from '../middleware/auth.middleware';

const router = Router();

// Current Manifest Batch & Staged Parcels
router.get('/current', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { agentId } = req.query;
    const effectiveAgentId = agentId || req.user?.agentId;

    const whereClause: any = { status: 'OPEN' };
    if (effectiveAgentId) {
      whereClause.agent = {
        OR: [{ agentId: String(effectiveAgentId) }, { id: String(effectiveAgentId) }],
      };
    }

    const batch = await prisma.manifestBatch.findFirst({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        agent: true,
        transactions: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            transactionId: true,
            idExpressAwb: true,
            destinationHub: true,
            serviceLevel: true,
            actualWeightKg: true,
            chargeableWeightKg: true,
            isVolumetricHigher: true,
            stagingBin: true,
            status: true,
            senderName: true,
            recipientName: true,
            shippingFee: true,
            createdAt: true,
          },
        },
      },
    });

    if (!batch) {
      return res.status(404).json({ success: false, message: 'Tidak ada batch manifest aktif' });
    }

    const binsSummary: Record<string, number> = {};
    batch.transactions.forEach((t) => {
      binsSummary[t.stagingBin] = (binsSummary[t.stagingBin] || 0) + 1;
    });

    res.json({
      success: true,
      batch: {
        id: batch.id,
        manifestBatchId: batch.manifestBatchId,
        status: batch.status,
        totalParcels: batch.totalParcels,
        totalWeightKg: batch.totalWeightKg,
        agent: batch.agent ? {
          agentId: batch.agent.agentId,
          branchName: batch.agent.branchName,
        } : null,
        binsSummary,
        transactions: batch.transactions,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Dedicated ID Express Fleet Handover & Batch Pickup Execution
router.post('/handover', async (req: Request, res: Response) => {
  try {
    const {
      manifestBatchId,
      fleetDriverName = 'Rahmat (ID Express Fleet 04)',
      driverPhone = '0812-9988-7711',
      vehiclePlate = 'B 9482 UDF',
      signatureData,
    } = req.body;

    const batch = await prisma.manifestBatch.findFirst({
      where: {
        OR: [{ manifestBatchId }, { status: 'OPEN' }],
      },
      include: {
        transactions: true,
        agent: true,
      },
    });

    if (!batch) {
      return res.status(404).json({ success: false, message: 'Batch manifest tidak ditemukan' });
    }

    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark batch as PICKED_UP
      const sealed = await tx.manifestBatch.update({
        where: { id: batch.id },
        data: {
          fleetDriverName,
          driverPhone,
          vehiclePlate,
          driverSignatureUrl: signatureData || 'DIGITAL_SIGNATURE_CONFIRMED',
          status: 'PICKED_UP',
          sealedAt: now,
          pickedUpAt: now,
        },
      });

      // 2. Mark all transactions as HANDED_OVER
      await tx.transaction.updateMany({
        where: { manifestBatchId: batch.id },
        data: {
          status: 'HANDED_OVER',
        },
      });

      // 3. Open a brand new manifest batch for following shift
      const todayStr = now.toISOString().slice(0, 10).replace(/-/g, '');
      const batchCount = await tx.manifestBatch.count();
      const nextBatchId = `MNF-JKT04-${todayStr}-${String(batchCount + 1).padStart(3, '0')}`;

      const newBatch = await tx.manifestBatch.create({
        data: {
          manifestBatchId: nextBatchId,
          agentId: batch.agentId,
          status: 'OPEN',
          totalParcels: 0,
          totalWeightKg: 0,
        },
      });

      return { sealed, newBatch };
    });

    res.json({
      success: true,
      message: 'Serah terima armada ID Express sukses. Manifest berhasil disegel!',
      handoverReport: {
        sealedManifestId: result.sealed.manifestBatchId,
        fleetDriver: fleetDriverName,
        vehiclePlate,
        pickedUpAt: now.toISOString(),
        totalParcelsHandedOver: batch.transactions.length,
        totalWeightKg: batch.totalWeightKg,
        nextActiveBatchId: result.newBatch.manifestBatchId,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Manifest Batch History
router.get('/history', async (req: Request, res: Response) => {
  try {
    const batches = await prisma.manifestBatch.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        _count: { select: { transactions: true } },
      },
    });

    res.json({ success: true, count: batches.length, batches });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
