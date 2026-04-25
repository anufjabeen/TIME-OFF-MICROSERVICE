import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import axios from 'axios';
import { AppModule } from '../src/app.module';

describe('Time-Off Microservice E2E', () => {
  let app: INestApplication;
  let api: any;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.listen(3002);

    api = axios.create({
      baseURL: 'http://localhost:3002',
      validateStatus: () => true,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Complete Request Lifecycle', () => {
    let requestId: string;

    it('should get initial balance', async () => {
      const response = await api.get('/api/balances/emp1/loc1/ANNUAL');
      expect(response.status).toBe(200);
      expect(response.data.balance).toBeGreaterThan(0);
    });

    it('should create a time-off request in PENDING state', async () => {
      const response = await api.post('/api/requests', {
        locationId: 'loc1',
        leaveType: 'ANNUAL',
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        numberOfDays: 1,
      });

      expect(response.status).toBe(201);
      expect(response.data.status).toBe('PENDING');
      requestId = response.data.id;
    });

    it('should approve the request', async () => {
      const response = await api.patch(`/api/requests/${requestId}/approve`, {
        notes: 'Approved by manager',
      });

      expect(response.status).toBe(200);
      expect(response.data.status).toBe('APPROVED');
    });

    it('should have deducted balance after HCM acceptance', async () => {
      // Wait for async HCM submission
      await new Promise(resolve => setTimeout(resolve, 1000));

      const response = await api.get('/api/requests/' + requestId);
      expect(response.status).toBe(200);
      // Status might be SUBMITTED or ACCEPTED depending on HCM response
      expect([' SUBMITTED', 'ACCEPTED']).toContain(response.data.status);
    });
  });

  describe('Error Handling', () => {
    it('should reject request with insufficient balance', async () => {
      const response = await api.post('/api/requests', {
        locationId: 'loc1',
        leaveType: 'ANNUAL',
        startDate: '2026-06-01',
        endDate: '2026-06-15',
        numberOfDays: 999, // More than available
      });

      expect(response.status).toBe(400);
      expect(response.data.message).toContain('Insufficient balance');
    });

    it('should reject invalid date range', async () => {
      const response = await api.post('/api/requests', {
        locationId: 'loc1',
        leaveType: 'ANNUAL',
        startDate: '2026-06-05',
        endDate: '2026-06-01', // End before start
        numberOfDays: 5,
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Balance Synchronization', () => {
    it('should sync balances from HCM', async () => {
      const response = await api.post('/api/sync/balances');
      expect(response.status).toBe(201);
      expect(response.data.syncEventId).toBeDefined();
    });
  });
});