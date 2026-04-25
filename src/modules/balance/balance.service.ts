import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';
import { TimeOffBalance } from '../../database/entities/time-off-balance.entity';
import { HcmService } from '../hcm/hcm.service';

@Injectable()
export class BalanceService {
  private readonly logger = new Logger(BalanceService.name);
  private readonly CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

  constructor(
    @InjectRepository(TimeOffBalance)
    private balanceRepository: Repository<TimeOffBalance>,
    private hcmService: HcmService,
  ) {}

  async getBalance(
    customerId: string,
    employeeId: string,
    locationId: string,
    leaveType: string,
  ): Promise<{ balance: number; isCached: boolean; isStale: boolean }> {
    const cached = await this.balanceRepository.findOne({
      where: {
        customerId,
        employeeId,
        locationId,
        leaveType,
      },
    });

    const now = Date.now();
    const isStale = cached && cached.lastSyncedAt && (now - cached.lastSyncedAt) > this.CACHE_TTL_MS;

    // If stale or missing, try to fetch from HCM
    if (!cached || isStale) {
      try {
        const hcmBalance = await this.hcmService.getBalance(
          employeeId,
          locationId,
          leaveType,
        );

        if (hcmBalance !== null) {
          const record = cached || new TimeOffBalance();
          record.id = record.id || uuid();
          record.customerId = customerId;
          record.employeeId = employeeId;
          record.locationId = locationId;
          record.leaveType = leaveType;
          record.balance = hcmBalance;
          record.lastSyncedAt = now;
          record.externalId = `${employeeId}:${locationId}:${leaveType}`;

          await this.balanceRepository.save(record);
          return { balance: hcmBalance, isCached: false, isStale: false };
        }
      } catch (error) {
        this.logger.warn(`Failed to fetch balance from HCM: ${error instanceof Error ? error.message : String(error)}`);
        // Fall through to cached value
      }
    }

    if (!cached) {
      throw new Error(
        `No balance found for employee ${employeeId} at location ${locationId} for ${leaveType}. HCM is unreachable.`,
      );
    }

    return {
      balance: cached.balance,
      isCached: true,
      isStale: isStale || false,
    };
  }

  async deductBalance(
    customerId: string,
    employeeId: string,
    locationId: string,
    leaveType: string,
    amount: number,
  ): Promise<void> {
    const balance = await this.balanceRepository.findOne({
      where: {
        customerId,
        employeeId,
        locationId,
        leaveType,
      },
    });

    if (!balance) {
      throw new Error(`Balance record not found for deduction`);
    }

    if (balance.balance < amount) {
      throw new Error(`Insufficient balance. Current: ${balance.balance}, Required: ${amount}`);
    }

    balance.balance -= amount;
    balance.updatedAt = new Date();
    await this.balanceRepository.save(balance);
  }

  async refundBalance(
    customerId: string,
    employeeId: string,
    locationId: string,
    leaveType: string,
    amount: number,
  ): Promise<void> {
    const balance = await this.balanceRepository.findOne({
      where: {
        customerId,
        employeeId,
        locationId,
        leaveType,
      },
    });

    if (!balance) {
      throw new Error(`Balance record not found for refund`);
    }

    balance.balance += amount;
    balance.updatedAt = new Date();
    await this.balanceRepository.save(balance);
  }

  async hasExternalUpdate(
    customerId: string,
    employeeId: string,
    locationId: string,
    leaveType: string,
  ): Promise<boolean> {
    const cached = await this.balanceRepository.findOne({
      where: {
        customerId,
        employeeId,
        locationId,
        leaveType,
      },
    });

    if (!cached) {
      return false;
    }

    try {
      const hcmBalance = await this.hcmService.getBalance(
        employeeId,
        locationId,
        leaveType,
      );

      return hcmBalance !== cached.balance;
    } catch (error) {
      this.logger.warn(`Failed to check external update: ${error.message}`);
      return false;
    }
  }
}