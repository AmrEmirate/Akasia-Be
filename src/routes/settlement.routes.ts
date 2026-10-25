import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';
import { authenticateToken, requireRole } from '../middleware/auth.middleware';

const router = Router();

// Get list of all registered sub-agents (Only for Akasia Pusat selector & audit)
router.get('/agents', authenticateToken, requireRole('AKASIA_PUSAT'), async (req: Request, res: Response) => {
  try {
    const agents = await prisma.agent.findMany({
      orderBy: { agentId: 'asc' },
      select: {
        id: true,
        agentId: true,
        branchName: true,
        buildingName: true,
        picName: true,
        phone: true,
        commissionBalance: true,
        cashDrawerBalance: true,
        isActive: true,
      },
    });
    res.json({ success: true, agents });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Commission & Settlement Periodic Summary (Role-Aware & Guarded: Sub-Agent vs Akasia Pusat)
router.get('/summary', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { period = '2024-10', role = 'sub_agent', agentId } = req.query;
    const currentUser = req.user!;

    // RBAC Security Check: If client asks for 'akasia_pusat' view, ensure caller is AKASIA_PUSAT
    if (role === 'akasia_pusat') {
      if (currentUser.role !== 'AKASIA_PUSAT') {
        return res.status(403).json({
          success: false,
          message: 'Akses Ditolak (403 Forbidden): Data konsolidasi sentral dan klaim komisi 25% ID Express hanya dapat diakses oleh Akasia Pusat.',
        });
      }

      const allAgents = await prisma.agent.findMany({
        orderBy: { agentId: 'asc' },
        include: {
          transactions: true,
          settlements: { orderBy: { createdAt: 'desc' } },
        },
      });

      // Total seluruh jaringan gerai Akasia
      const totalSystemParcels = await prisma.transaction.count();
      const sumResult = await prisma.transaction.aggregate({
        _sum: {
          shippingFee: true,
          totalAmount: true,
          subAgentCommission: true,
          chargeableWeightKg: true,
        },
      });

      const totalGrossShippingRevenue = sumResult._sum.shippingFee || 0;
      const totalWeightKg = Number((sumResult._sum.chargeableWeightKg || 0).toFixed(1));

      // SKEMA KOMISI RESMI:
      // A. ID Express -> Akasia Pusat: 25% dari total ongkos kirim
      const idExpressCommissionRate = 25.0;
      const totalIdExpressCommissionClaim = Math.round(totalGrossShippingRevenue * 0.25);

      // B. Akasia Pusat -> Masing-masing Sub Agent: 20% dari ongkos kirim
      const subAgentCommissionRate = 20.0;
      const totalSubAgentCommissionPayable = Math.round(totalGrossShippingRevenue * 0.20);

      // C. Dukungan Sistem Developer: 20% dari komisi yang diterima Akasia dari ID Express
      // (20% x 25% = 5% dari total gross ongkos kirim)
      const developerCommissionRate = '20% dari Komisi ID Express (5.0% Net Gross)';
      const developerSupportCommission = Math.round(totalIdExpressCommissionClaim * 0.20);

      // D. Margin Bersih Akasia Pusat (Sebelum OPEX Gerai):
      // 25% - 20% - Developer Share
      const akasiaPusatGrossMargin = totalIdExpressCommissionClaim - totalSubAgentCommissionPayable; // 5%
      const akasiaPusatNetMargin = akasiaPusatGrossMargin - developerSupportCommission;

      // Breakdown Rincian Masing-Masing Sub-Agent
      const agentBreakdown = allAgents.map((ag) => {
        const agParcels = ag.transactions.length;
        const agGrossRevenue = ag.transactions.reduce((acc, t) => acc + t.shippingFee, 0);
        const agCommission = Math.round(agGrossRevenue * 0.20); // 20% ke sub agent
        const idExpShare = Math.round(agGrossRevenue * 0.25); // 25% dari ID Express
        const akasiaShare = idExpShare - agCommission; // 5% margin Akasia Pusat

        return {
          id: ag.id,
          agentId: ag.agentId,
          branchName: ag.branchName,
          buildingName: ag.buildingName,
          picName: ag.picName,
          phone: ag.phone,
          totalParcels: agParcels,
          grossRevenue: agGrossRevenue,
          idExpressCommissionClaim25: idExpShare,
          subAgentCommissionPayable20: agCommission,
          akasiaNetShare5: akasiaShare,
          commissionBalance: ag.commissionBalance,
          settlementStatus: ag.commissionBalance > 0 ? 'READY_FOR_PAYOUT' : 'SETTLED',
        };
      });

      return res.json({
        success: true,
        viewMode: 'AKASIA_PUSAT',
        period,
        executiveSummary: {
          totalSystemParcels,
          totalWeightKg,
          totalGrossShippingRevenue,
          idExpressCommissionRate: '25.0%',
          totalIdExpressCommissionClaim,
          subAgentCommissionRate: '20.0%',
          totalSubAgentCommissionPayable,
          developerCommissionRate,
          developerSupportCommission,
          akasiaPusatGrossMargin,
          akasiaPusatNetMargin,
        },
        agentBreakdown,
        cutoffAndContract: {
          cutoffSchedule: 'Setiap Akhir Bulan (Tanggal 28-31) Cut-Off Transaksi',
          reconciliationCycle: 'Bulanan (Monthly Billing ID Express × Akasia)',
          centralAccounts: [
            { bank: 'BCA Akasia Pusat', accountNo: '8830-192-881', holder: 'PT Akasia Logistik Indonesia' },
            { bank: 'Mandiri Akasia Pusat', accountNo: '137-00-9928172-1', holder: 'PT Akasia Logistik Indonesia' },
          ],
          qrisMerchant: 'NMID: ID1020088192837 (Akasia Sentral QRIS)',
          systemSupportContract: 'Perjanjian Dukungan Sistem 5 Tahun (SLA & Server Maintenance)',
        },
      });
    }

    // =========================================================================
    // 2. TAMPILAN SUB-AGENT (GERAI POS)
    // PRIVASI: SUB-AGENT TIDAK MELIHAT KOMISI ID EXPRESS KE PUSAT (25%)
    // =========================================================================
    // Strict isolation: Sub-Agent can ONLY see their own bound branch data
    const effectiveAgentId = currentUser.role === 'SUB_AGENT'
      ? (currentUser.agentId || 'AG-0418')
      : (agentId ? String(agentId) : 'AG-0418');

    const agent = await prisma.agent.findFirst({
      where: { OR: [{ agentId: effectiveAgentId }, { id: effectiveAgentId }] },
    });

    if (!agent) {
      return res.status(404).json({ success: false, message: 'Sub-agent tidak ditemukan' });
    }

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

    // Sub Agent Tier / Skema Komisi dari Akasia Pusat (20% atau flat Rp 1.100)
    const tierPercent = 20;
    const subAgentCommissionEarned = Math.round(grossRevenue * 0.20);

    const settlements = await prisma.commissionSettlement.findMany({
      where: { agentId: agent.id },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      success: true,
      viewMode: 'SUB_AGENT',
      period,
      agent: {
        agentId: agent.agentId,
        branchName: agent.branchName,
        buildingName: agent.buildingName,
        picName: agent.picName,
        phone: agent.phone,
      },
      volumeProgress: {
        totalParcels,
        totalWeightKg: Number((sumResult._sum.chargeableWeightKg || 0).toFixed(1)),
        currentTier: 'Sub-Agent Resmi (Komisi 20%)',
        tierPercent,
        nextTierThreshold: 500,
        parcelsUntilNextTier: Math.max(0, 500 - totalParcels),
        progressPercent: Math.min(100, Math.round((totalParcels / 500) * 100)),
      },
      financialSummary: {
        grossShippingRevenue: grossRevenue,
        commissionScheme: '20% dari Ongkos Kirim (atau Rp 1.100/koli)',
        subAgentCommissionEarned,
        commissionBalanceUnwithdrawn: agent.commissionBalance,
      },
      volumeTiersContract: [
        { tier: 'Reguler Sub-Agent', minVolume: '1 - 200 Koli', rate: '20% (Akasia Pusat)', status: 'ACTIVE' },
        { tier: 'Mitra Prioritas Gerai', minVolume: '201 - 500 Koli', rate: '20% + Prioritas Pickup', status: totalParcels >= 200 ? 'ACTIVE' : 'LOCKED' },
        { tier: 'Master Sub-Agent', minVolume: '> 500 Koli', rate: '20% + Insentif Bulanan Gerai', status: totalParcels > 500 ? 'ACTIVE' : 'LOCKED' },
      ],
      settlementInvoices: settlements,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Trigger settlement payout to sub-agent
router.post('/payout', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { settlementId, agentId } = req.body;
    const currentUser = req.user!;

    if (settlementId) {
      const settlement = await prisma.commissionSettlement.findFirst({
        where: { OR: [{ id: settlementId }, { settlementId }] },
        include: { agent: true },
      });

      if (!settlement) {
        return res.status(404).json({ success: false, message: 'Settlement tidak ditemukan' });
      }

      // Check if sub-agent owns this settlement or is Akasia Pusat
      if (currentUser.role === 'SUB_AGENT' && settlement.agent.agentId !== currentUser.agentId) {
        return res.status(403).json({
          success: false,
          message: 'Akses Ditolak: Anda tidak dapat mencairkan settlement gerai lain.',
        });
      }

      const updated = await prisma.commissionSettlement.update({
        where: { id: settlement.id },
        data: {
          status: 'PAID_OUT',
          paidAt: new Date(),
        },
      });

      return res.json({
        success: true,
        message: 'Settlement komisi berhasil dicairkan ke rekening operasional sub-agen',
        settlement: updated,
      });
    }

    if (agentId) {
      // Direct agent balance payout requires Akasia Pusat role
      if (currentUser.role !== 'AKASIA_PUSAT') {
        return res.status(403).json({
          success: false,
          message: 'Akses Ditolak (403): Hanya Akasia Pusat yang berwenang mengeksekusi pembayaran saldo komisi antar sub-agen.',
        });
      }

      const agent = await prisma.agent.findFirst({
        where: { OR: [{ agentId }, { id: agentId }] },
      });

      if (!agent) {
        return res.status(404).json({ success: false, message: 'Data sub-agen tidak ditemukan' });
      }

      const payoutAmount = agent.commissionBalance;
      await prisma.agent.update({
        where: { id: agent.id },
        data: { commissionBalance: 0 },
      });

      return res.json({
        success: true,
        message: `Pencairan komisi Rp ${payoutAmount.toLocaleString('id-ID')} untuk ${agent.branchName} (${agent.agentId}) berhasil diproses`,
        agentId: agent.agentId,
        payoutAmount,
      });
    }

    res.status(400).json({ success: false, message: 'Parameter settlementId atau agentId wajib disertakan' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
