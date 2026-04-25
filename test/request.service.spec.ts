import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { RequestService } from '../src/modules/request/request.service';
import { TimeOffRequest, RequestStatus } from '../src/database/entities/time-off-request.entity';
import { BalanceService } from '../src/modules/balance/balance.service';
import { HcmService } from '../src/modules/hcm/hcm.service';

describe('RequestService', () => {
  let service: RequestService;
  let mockRepository: any;
  let mockBalanceService: any;
  let mockHcmService: any;

  beforeEach(async () => {
    mockRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
    };

    mockBalanceService = {
      getBalance: jest.fn(),
      deductBalance: jest.fn(),
      refundBalance: jest.fn(),
    };

    mockHcmService = {
      submitTimeOffRequest: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RequestService,
        {
          provide: getRepositoryToken(TimeOffRequest),
          useValue: mockRepository,
        },
        {
          provide: BalanceService,
          useValue: mockBalanceService,
        },
        {
          provide: HcmService,
          useValue: mockHcmService,
        },
      ],
    }).compile();

    service = module.get<RequestService>(RequestService);
  });

  describe('createRequest', () => {
    it('should create request if balance available', async () => {
      mockBalanceService.getBalance.mockResolvedValue({
        balance: 10,
        isStale: false,
      });

      const dto = {
        locationId: 'LOC1',
        leaveType: 'ANNUAL',
        startDate: '2026-05-01',
        endDate: '2026-05-02',
        numberOfDays: 1,
      };

      const result = await service.createRequest('tenant1', 'emp1', dto);

      expect(result.status).toBe(RequestStatus.PENDING);
      expect(mockRepository.save).toHaveBeenCalled();
    });

    it('should reject if insufficient balance', async () => {
      mockBalanceService.getBalance.mockResolvedValue({
        balance: 1,
        isStale: false,
      });

      const dto = {
        locationId: 'LOC1',
        leaveType: 'ANNUAL',
        startDate: '2026-05-01',
        endDate: '2026-05-05',
        numberOfDays: 5,
      };

      await expect(service.createRequest('tenant1', 'emp1', dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('approveRequest', () => {
    it('should approve request and transition to APPROVED', async () => {
      const request = {
        id: 'req1',
        status: RequestStatus.PENDING,
        employeeId: 'emp1',
        locationId: 'LOC1',
        leaveType: 'ANNUAL',
        numberOfDays: 2,
      };
      mockRepository.findOne.mockResolvedValue(request);
      mockBalanceService.getBalance.mockResolvedValue({
        balance: 10,
        isStale: false,
      });

      await service.approveRequest('tenant1', 'req1', 'mgr1', 'Approved');

      expect(request.status).toBe(RequestStatus.APPROVED);
      expect(mockRepository.save).toHaveBeenCalled();
    });

    it('should reject approval if balance insufficient', async () => {
      const request = {
        id: 'req1',
        status: RequestStatus.PENDING,
        numberOfDays: 10,
      };
      mockRepository.findOne.mockResolvedValue(request);
      mockBalanceService.getBalance.mockResolvedValue({
        balance: 2,
        isStale: false,
      });

      await expect(service.approveRequest('tenant1', 'req1', 'mgr1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('withdrawRequest', () => {
    it('should refund balance for accepted requests', async () => {
      const request = {
        id: 'req1',
        status: RequestStatus.ACCEPTED,
        customerId: 'tenant1',
        employeeId: 'emp1',
        locationId: 'LOC1',
        leaveType: 'ANNUAL',
        numberOfDays: 2,
      };
      mockRepository.findOne.mockResolvedValue(request);

      await service.withdrawRequest('req1');

      expect(mockBalanceService.refundBalance).toHaveBeenCalledWith(
        'tenant1',
        'emp1',
        'LOC1',
        'ANNUAL',
        2,
      );
      expect(request.status).toBe(RequestStatus.WITHDRAWN);
    });
  });
});