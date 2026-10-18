import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';

const router = Router();

// Commission & Settlement Periodic Summary
router.get('/summary', async (req: Request, res: Response) => {
  try {
    const { period = '2024-10' } = req.query;

    const agent = await prisma.agent.findFirst({
      where: { agentId: 'AG-0418' },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Agent tidak ditemukan' });
    }

    // Aggregate all transactions
    const totalTransactions = await prisma.transaction.count({
      where: { agentId: agent.id },
    });

    const sumResult = await prisma.transaction.aggregate({
      where: { agentId: agent.id },
      _sum: {
        totalAmount: true,
        shippingFee: true,
        subAgentCommission: true,
        chargeableWeightKg: true,
      },
    });

    const grossRevenue = sumResult._sum.shippingFee || 0;
    const totalParcels = totalTransactions || 0;

    // Determine current volume tier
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

    // Get settlement records
    const settlements = await prisma.commissionSettlement.findMany({
      where: { agentId: agent.id },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      success: true,
      period,
      agent: {
        agentId: agent.agentId,
        branchName: agent.branchName,
        buildingName: agent.buildingName,
      },
      volumeProgress: {
        totalParcels,
        totalWeightKg: Number((sumResult._sum.chargeableWeightKg || 0).toFixed(1)),
        currentTier,
        tierPercent,
        nextTierThreshold,
        parcelsUntilNextTier,
        progressPercent: Math.min(100, Math.round((totalParcels / 500) * 100)),
      },
      financialSummary: {
        grossShippingRevenue: grossRevenue,
        totalInsuranceCollected: sumResult._sum.totalAmount ? sumResult._sum.totalAmount - grossRevenue : 0,
        subAgentCommissionEarned: calculatedCommission,
        carrierNetRemittance: grossRevenue - calculatedCommission,
        commissionBalanceUnwithdrawn: agent.commissionBalance,
      },
      volumeTiersContract: [
        { tier: 'Tier 1 (Bronze)', minVolume: '0 - 200 Koli', rate: '15%', status: totalParcels >= 200 ? 'ACHIEVED' : 'ACTIVE' },
        { tier: 'Tier 2 (Silver)', minVolume: '201 - 500 Koli', rate: '20%', status: totalParcels > 500 ? 'ACHIEVED' : totalParcels > 200 ? 'ACTIVE' : 'LOCKED' },
        { tier: 'Tier 3 (Gold Partner)', minVolume: '> 500 Koli', rate: '25% + Bonus Rp 500K', status: totalParcels > 500 ? 'ACTIVE' : 'LOCKED' },
      ],
      settlementInvoices: settlements,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Trigger settlement payout to sub-agent
router.post('/payout', async (req: Request, res: Response) => {
  try {
    const { settlementId } = req.body;

    const settlement = await prisma.commissionSettlement.findFirst({
      where: { OR: [{ id: settlementId }, { settlementId }] },
    });

    if (!settlement) {
      return res.status(404).json({ success: false, message: 'Settlement tidak ditemukan' });
    }

    const updated = await prisma.commissionSettlement.update({
      where: { id: settlement.id },
      data: {
        status: 'PAID_OUT',
        paidAt: new Date(),
      },
    });

    res.json({
      success: true,
      message: 'Settlement komisi berhasil dicairkan ke rekening operasional sub-agen',
      settlement: updated,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
