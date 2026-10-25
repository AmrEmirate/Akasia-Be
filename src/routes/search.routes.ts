import { Router, Request, Response } from 'express';
import prisma from '../prisma/client';
import { optionalAuth } from '../middleware/auth.middleware';

const router = Router();

// Multi-Search Universal Lookup (Customer ID, Phone, AWB, Manifest, TRX)
router.get('/lookup', async (req: Request, res: Response) => {
  try {
    const { query } = req.query;

    if (!query) {
      return res.status(400).json({ success: false, message: 'Parameter query pencarian wajib diisi' });
    }

    const q = String(query).trim();

    // 1. Search Transactions
    const transactions = await prisma.transaction.findMany({
      where: {
        OR: [
          { idExpressAwb: { contains: q, mode: 'insensitive' } },
          { transactionId: { contains: q, mode: 'insensitive' } },
          { senderPhone: { contains: q, mode: 'insensitive' } },
          { recipientPhone: { contains: q, mode: 'insensitive' } },
          { senderName: { contains: q, mode: 'insensitive' } },
          { recipientName: { contains: q, mode: 'insensitive' } },
          { manifestBatch: { manifestBatchId: { contains: q, mode: 'insensitive' } } },
          { customer: { customerId: { contains: q, mode: 'insensitive' } } },
        ],
      },
      include: {
        customer: true,
        manifestBatch: true,
        complaintLogs: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    // 2. Search Customers
    const customers = await prisma.customer.findMany({
      where: {
        OR: [
          { customerId: { contains: q, mode: 'insensitive' } },
          { fullName: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          { companyName: { contains: q, mode: 'insensitive' } },
        ],
      },
      include: {
        transactions: {
          take: 5,
          orderBy: { createdAt: 'desc' },
        },
      },
      take: 10,
    });

    // 3. Search Manifest Batches
    const manifestBatches = await prisma.manifestBatch.findMany({
      where: {
        OR: [
          { manifestBatchId: { contains: q, mode: 'insensitive' } },
          { fleetDriverName: { contains: q, mode: 'insensitive' } },
          { vehiclePlate: { contains: q, mode: 'insensitive' } },
        ],
      },
      include: {
        _count: { select: { transactions: true } },
      },
      take: 5,
    });

    res.json({
      success: true,
      query: q,
      results: {
        transactionsCount: transactions.length,
        transactions,
        customersCount: customers.length,
        customers,
        manifestBatchesCount: manifestBatches.length,
        manifestBatches,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Record Customer Service / In-Store Complaint Note
router.post('/complaint', optionalAuth, async (req: Request, res: Response) => {
  try {
    const { transactionId, idExpressAwb, customerPhone, reporterName, issueCategory, notes } = req.body;
    const finalReporter = reporterName || req.user?.fullName || 'Petugas CS Gerai';

    if (!notes) {
      return res.status(400).json({ success: false, message: 'Catatan keluhan pelanggan wajib diisi' });
    }

    const complaint = await prisma.complaintLog.create({
      data: {
        transactionId: transactionId || undefined,
        idExpressAwb,
        customerPhone,
        reporterName: finalReporter,
        issueCategory: issueCategory || 'GENERAL_INQUIRY',
        notes,
        status: 'OPEN',
      },
    });

    res.status(201).json({
      success: true,
      message: 'Catatan komplain berhasil didokumentasikan di database gerai',
      complaint,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// List all complaints
router.get('/complaints', async (req: Request, res: Response) => {
  try {
    const complaints = await prisma.complaintLog.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        transaction: {
          select: {
            idExpressAwb: true,
            destinationHub: true,
            status: true,
          },
        },
      },
      take: 50,
    });

    res.json({ success: true, count: complaints.length, complaints });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
