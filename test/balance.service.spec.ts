import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BalanceService } from '../src/modules/balance/balance.service';
import { TimeOffBalance } from '../src/database/entities/time-off-balance.entity';
import { HcmService } from '../src/modules/hcm/hcm.service';

describe('BalanceService', () => {
  let service: BalanceService;
  let mockRepository: any;
  let mockHcmService: any;

  beforeEach(async () => {
    mockRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    mockHcmService = {
      getBalance: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BalanceService,
        {
          provide: getRepositoryToken(TimeOffBalance),
          useValue: mockRepository,
        },
        {
          provide: HcmService,
          useValue: mockHcmService,
        },
      ],
    }).compile();

    service = module.get<BalanceService>(BalanceService);
  });

  describe('getBalance', () => {
    it('should return cached balance if not stale', async () => {
      const cached = {
        balance: 5,
        lastSyncedAt: Date.now() - 100, // 100ms ago
      };
      mockRepository.findOne.mockResolvedValue(cached);

      const result = await service.getBalance('tenant1', 'emp1', 'loc1', 'ANNUAL');

      expect(result.balance).toBe(5);
      expect(result.isCached).toBe(true);
      expect(result.isStale).toBe(false);
      expect(mockHcmService.getBalance).not.toHaveBeenCalled();
    });

    it('should fetch from HCM if cache is stale', async () => {
      const cached = {
        id: '123',
        balance: 5,
        lastSyncedAt: Date.now() - (2 * 60 * 60 * 1000), // 2 hours ago
      };
      mockRepository.findOne.mockResolvedValue(cached);
      mockHcmService.getBalance.mockResolvedValue(7);

      const result = await service.getBalance('tenant1', 'emp1', 'loc1', 'ANNUAL');

      expect(result.balance).toBe(7);
      expect(result.isCached).toBe(false);
      expect(mockHcmService.getBalance).toHaveBeenCalled();
    });

    it('should throw if balance not found and HCM unavailable', async () => {
      mockRepository.findOne.mockResolvedValue(null);
      mockHcmService.getBalance.mockRejectedValue(new Error('HCM down'));

      await expect(service.getBalance('tenant1', 'emp1', 'loc1', 'ANNUAL')).rejects.toThrow();
    });
  });

  describe('deductBalance', () => {
    it('should deduct balance successfully', async () => {
      const balance = { balance: 5, updatedAt: new Date() };
      mockRepository.findOne.mockResolvedValue(balance);

      await service.deductBalance('tenant1', 'emp1', 'loc1', 'ANNUAL', 2);

      expect(balance.balance).toBe(3);
      expect(mockRepository.save).toHaveBeenCalledWith(balance);
    });

    it('should reject insufficient balance', async () => {
      const balance = { balance: 1, updatedAt: new Date() };
      mockRepository.findOne.mockResolvedValue(balance);

      await expect(service.deductBalance('tenant1', 'emp1', 'loc1', 'ANNUAL', 2)).rejects.toThrow(
        'Insufficient balance',
      );
    });
  });

  describe('hasExternalUpdate', () => {
    it('should detect external balance changes', async () => {
      const cached = { balance: 5 };
      mockRepository.findOne.mockResolvedValue(cached);
      mockHcmService.getBalance.mockResolvedValue(7);

      const hasUpdate = await service.hasExternalUpdate('tenant1', 'emp1', 'loc1', 'ANNUAL');

      expect(hasUpdate).toBe(true);
    });

    it('should return false if balance unchanged', async () => {
      const cached = { balance: 5 };
      mockRepository.findOne.mockResolvedValue(cached);
      mockHcmService.getBalance.mockResolvedValue(5);

      const hasUpdate = await service.hasExternalUpdate('tenant1', 'emp1', 'loc1', 'ANNUAL');

      expect(hasUpdate).toBe(false);
    });
  });
});