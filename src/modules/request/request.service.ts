import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';
import { TimeOffRequest, RequestStatus } from '../../database/entities/time-off-request.entity';
import { BalanceService } from '../balance/balance.service';
import { HcmService } from '../hcm/hcm.service';
import { CreateRequestDto } from './dto/create-request.dto';

@Injectable()
export class RequestService {
  private readonly logger = new Logger(RequestService.name);

  constructor(
    @InjectRepository(TimeOffRequest)
    private requestRepository: Repository<TimeOffRequest>,
    private balanceService: BalanceService,
    private hcmService: HcmService,
  ) {}

  async createRequest(
    customerId: string,
    employeeId: string,
    dto: CreateRequestDto,
  ): Promise<TimeOffRequest> {
    // Validate balance
    const { balance, isStale } = await this.balanceService.getBalance(
      customerId,
      employeeId,
      dto.locationId,
      dto.leaveType,
    );

    if (balance < dto.numberOfDays) {
      throw new BadRequestException(
        `Insufficient balance. Available: ${balance}, Requested: ${dto.numberOfDays}`,
      );
    }

    if (isStale) {
      this.logger.warn(`Balance is stale for employee ${employeeId}. Cache age > 1 hour`);
    }

    // Create request in PENDING state
    const request = new TimeOffRequest();
    request.id = uuid();
    request.customerId = customerId;
    request.employeeId = employeeId;
    request.locationId = dto.locationId;
    request.leaveType = dto.leaveType;
    request.startDate = dto.startDate;
    request.endDate = dto.endDate;
    request.numberOfDays = dto.numberOfDays;
    request.status = RequestStatus.PENDING;
    request.balanceAtTime = balance;

    await this.requestRepository.save(request);
    this.logger.log(`Created request ${request.id} for employee ${employeeId}`);

    return request;
  }

  async approveRequest(
    customerId: string,
    requestId: string,
    approverId: string,
    notes?: string,
  ): Promise<TimeOffRequest> {
    const request = await this.requestRepository.findOne({ where: { id: requestId } });
    if (!request) {
      throw new BadRequestException('Request not found');
    }

    if (request.status !== RequestStatus.PENDING) {
      throw new BadRequestException(`Cannot approve request in ${request.status} status`);
    }

    // Double-check balance before approval
    const { balance, isStale } = await this.balanceService.getBalance(
      customerId,
      request.employeeId,
      request.locationId,
      request.leaveType,
    );

    if (balance < request.numberOfDays) {
      throw new BadRequestException(
        `Balance insufficient at approval. Current: ${balance}, Required: ${request.numberOfDays}`,
      );
    }

    request.status = RequestStatus.APPROVED;
    request.approvedBy = approverId;
    request.approvalNotes = notes;
    request.balanceAtTime = balance;

    await this.requestRepository.save(request);

    // Submit to HCM asynchronously
    this.submitToHcmAsync(customerId, request).catch(err =>
      this.logger.error(`Failed to submit request ${requestId} to HCM: ${err.message}`),
    );

    return request;
  }

  async rejectRequest(
    requestId: string,
    approverId: string,
    reason: string,
  ): Promise<TimeOffRequest> {
    const request = await this.requestRepository.findOne({ where: { id: requestId } });
    if (!request) {
      throw new BadRequestException('Request not found');
    }

    request.status = RequestStatus.REJECTED;
    request.approvedBy = approverId;
    request.approvalNotes = reason;

    await this.requestRepository.save(request);
    return request;
  }

  async withdrawRequest(requestId: string): Promise<TimeOffRequest> {
    const request = await this.requestRepository.findOne({ where: { id: requestId } });
    if (!request) {
      throw new BadRequestException('Request not found');
    }

    if (request.status === RequestStatus.ACCEPTED) {
      // Refund balance if already deducted
      await this.balanceService.refundBalance(
        request.customerId,
        request.employeeId,
        request.locationId,
        request.leaveType,
        request.numberOfDays,
      );
    }

    request.status = RequestStatus.WITHDRAWN;
    await this.requestRepository.save(request);

    return request;
  }

  async getRequest(requestId: string): Promise<TimeOffRequest> {
    const request = await this.requestRepository.findOne({ where: { id: requestId } });
    if (!request) {
      throw new BadRequestException('Request not found');
    }
    return request;
  }

  async getRequestsByEmployee(customerId: string, employeeId: string): Promise<TimeOffRequest[]> {
    return this.requestRepository.find({
      where: { customerId, employeeId },
      order: { createdAt: 'DESC' },
    });
  }

  private async submitToHcmAsync(customerId: string, request: TimeOffRequest): Promise<void> {
    try {
      // Wait a bit to ensure balance is synced
      await new Promise(resolve => setTimeout(resolve, 500));

      const isValid = await this.hcmService.submitTimeOffRequest({
        employeeId: request.employeeId,
        locationId: request.locationId,
        leaveType: request.leaveType,
        startDate: request.startDate,
        endDate: request.endDate,
        numberOfDays: request.numberOfDays,
        externalRequestId: request.id,
      });

      if (isValid) {
        request.status = RequestStatus.ACCEPTED;
        request.hcmRequestId = `HCM-${request.id}`;

        // Deduct balance
        await this.balanceService.deductBalance(
          customerId,
          request.employeeId,
          request.locationId,
          request.leaveType,
          request.numberOfDays,
        );

        this.logger.log(`Request ${request.id} accepted by HCM`);
      } else {
        request.status = RequestStatus.REJECTED;
        request.hcmError = 'HCM rejected the request';
      }

      request.status = RequestStatus.SUBMITTED;
      await this.requestRepository.save(request);
    } catch (error) {
      request.status = RequestStatus.REJECTED;
      request.hcmError = error.message;
      await this.requestRepository.save(request);
      this.logger.error(`HCM submission failed for request ${request.id}: ${error.message}`);
    }
  }
}