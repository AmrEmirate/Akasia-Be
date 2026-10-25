import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import posRoutes from './routes/pos.routes';
import manifestRoutes from './routes/manifest.routes';
import settlementRoutes from './routes/settlement.routes';
import searchRoutes from './routes/search.routes';
import authRoutes from './routes/auth.routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5002;

// Middlewares
app.use(
  cors({
    origin: '*',
    credentials: true,
  })
);
app.use(express.json());

// API Health Check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'online',
    system: 'Akasia Logistik Sub-Agent POS & ID Express Operations API',
    version: '3.0.0-final',
    timestamp: new Date().toISOString(),
    features: [
      'Sub-Agent Counter POS Interface & Digital Scale COM3 Readout',
      'In-Store Physical Scale & Volumetric Audit ((L*W*H)/6000 vs Actual)',
      'Dedicated ID Express Direct Integration & 100x150mm Thermal Printing',
      'Manifest Batch Management & Armada Batch Pickup Handover',
      'Periodic Commission Milestone & Sub-Agent Revenue Sharing Engine',
      'Integrated Multi-Search Lookup & In-Store Complaint Logging',
      'JWT Authentication & Multi-Role RBAC (Akasia Pusat vs Sub-Agent)',
    ],
  });
});

// Route Registrations
app.use('/api/auth', authRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/manifest', manifestRoutes);
app.use('/api/settlement', settlementRoutes);
app.use('/api/search', searchRoutes);

// Global Error Handler
app.use((err: any, req: Request, res: Response, next: any) => {
  console.error('Unhandled Server Error [Akasia]:', err);
  res.status(500).json({
    success: false,
    message: 'Internal Server Error',
    error: err.message,
  });
});

// Start Server
app.listen(PORT, () => {
  console.log(`🚀 [Akasia BE] Sub-Agent POS API Server berjalan di http://localhost:${PORT}`);
});
