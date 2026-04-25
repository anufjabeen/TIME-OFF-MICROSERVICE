"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testing_1 = require("@nestjs/testing");
const typeorm_1 = require("@nestjs/typeorm");
const common_1 = require("@nestjs/common");
const request_service_1 = require("../src/modules/request/request.service");
const time_off_request_entity_1 = require("../src/database/entities/time-off-request.entity");
const balance_service_1 = require("../src/modules/balance/balance.service");
const hcm_service_1 = require("../src/modules/hcm/hcm.service");
describe('RequestService', () => {
    let service;
    let mockRepository;
    let mockBalanceService;
    let mockHcmService;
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
        const module = await testing_1.Test.createTestingModule({
            providers: [
                request_service_1.RequestService,
                {
                    provide: (0, typeorm_1.getRepositoryToken)(time_off_request_entity_1.TimeOffRequest),
                    useValue: mockRepository,
                },
                {
                    provide: balance_service_1.BalanceService,
                    useValue: mockBalanceService,
                },
                {
                    provide: hcm_service_1.HcmService,
                    useValue: mockHcmService,
                },
            ],
        }).compile();
        service = module.get(request_service_1.RequestService);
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
            expect(result.status).toBe(time_off_request_entity_1.RequestStatus.PENDING);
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
            await expect(service.createRequest('tenant1', 'emp1', dto)).rejects.toThrow(common_1.BadRequestException);
        });
    });
    describe('approveRequest', () => {
        it('should approve request and transition to APPROVED', async () => {
            const request = {
                id: 'req1',
                status: time_off_request_entity_1.RequestStatus.PENDING,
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
            expect(request.status).toBe(time_off_request_entity_1.RequestStatus.APPROVED);
            expect(mockRepository.save).toHaveBeenCalled();
        });
        it('should reject approval if balance insufficient', async () => {
            const request = {
                id: 'req1',
                status: time_off_request_entity_1.RequestStatus.PENDING,
                numberOfDays: 10,
            };
            mockRepository.findOne.mockResolvedValue(request);
            mockBalanceService.getBalance.mockResolvedValue({
                balance: 2,
                isStale: false,
            });
            await expect(service.approveRequest('tenant1', 'req1', 'mgr1')).rejects.toThrow(common_1.BadRequestException);
        });
    });
    describe('withdrawRequest', () => {
        it('should refund balance for accepted requests', async () => {
            const request = {
                id: 'req1',
                status: time_off_request_entity_1.RequestStatus.ACCEPTED,
                customerId: 'tenant1',
                employeeId: 'emp1',
                locationId: 'LOC1',
                leaveType: 'ANNUAL',
                numberOfDays: 2,
            };
            mockRepository.findOne.mockResolvedValue(request);
            await service.withdrawRequest('req1');
            expect(mockBalanceService.refundBalance).toHaveBeenCalledWith('tenant1', 'emp1', 'LOC1', 'ANNUAL', 2);
            expect(request.status).toBe(time_off_request_entity_1.RequestStatus.WITHDRAWN);
        });
    });
});
