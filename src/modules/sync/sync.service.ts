import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';
import { TimeOffBalance } from '../../database/entities/time-off-balance.entity';
import { BalanceSyncEvent, SyncStatus, SyncType } from '../../database/entities/balance-sync-event.entity';
import { HcmService } from '../hcm/hcm.service';

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private isSyncing = false;

  constructor(
    @InjectRepository(TimeOffBalance)
    private balanceRepository: Repository<TimeOffBalance>,
    @InjectRepository(BalanceSyncEvent)
    private syncEventRepository: Repository<BalanceSyncEvent>,
    private hcmService: HcmService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async nightlySync(): Promise<void> {
    await this.syncBalances('default', SyncType.BATCH);
  }

  async syncBalances(customerId: string, syncType: SyncType): Promise<BalanceSyncEvent> {
    if (this.isSyncing) {
      this.logger.warn('Sync already in progress, skipping');
      return null;
    }

    this.isSyncing = true;
    const syncEvent = new BalanceSyncEvent();
    syncEvent.id = uuid();
    syncEvent.customerId = customerId;
    syncEvent.syncType = syncType;
    syncEvent.status = SyncStatus.STARTED;
    syncEvent.startedAt = Date.now();
    syncEvent.recordsProcessed = 0;
    syncEvent.recordsSucceeded = 0;
    syncEvent.recordsFailed = 0;

    try {
      await this.syncEventRepository.save(syncEvent);
      this.logger.log(`Starting ${syncType} sync for customer ${customerId}`);

      const balances = await this.hcmService.getBatchBalances(customerId);
      if (!balances || balances.length === 0) {
        syncEvent.status = SyncStatus.FAILED;
        syncEvent.errorMessage = 'No balances returned from HCM';
        await this.syncEventRepository.save(syncEvent);
        return syncEvent;
      }

      for (const balance of balances) {
        syncEvent.recordsProcessed++;

        try {
          await this.upsertBalance(customerId, balance);
          syncEvent.recordsSucceeded++;
        } catch (error) {
          syncEvent.recordsFailed++;
          this.logger.error(`Failed to upsert balance: ${error.message}`);
        }
      }

      syncEvent.status = SyncStatus.COMPLETED;
      syncEvent.completedAt = Date.now();
      this.logger.log(`Sync completed: ${syncEvent.recordsSucceeded}/${syncEvent.recordsProcessed} succeeded`);
    } catch (error) {
      syncEvent.status = SyncStatus.FAILED;
      syncEvent.errorMessage = error.message;
      this.logger.error(`Sync failed: ${error.message}`);
    } finally {
      await this.syncEventRepository.save(syncEvent);
      this.isSyncing = false;
    }

    return syncEvent;
  }

  private async upsertBalance(customerId: string, hcmBalance: any): Promise<void> {
    let record = await this.balanceRepository.findOne({
      where: {
        customerId,
        employeeId: hcmBalance.employeeId,
        locationId: hcmBalance.locationId,
        leaveType: hcmBalance.leaveType,
      },
    });

    if (!record) {
      record = new TimeOffBalance();
      record.id = uuid();
    }

    record.customerId = customerId;
    record.employeeId = hcmBalance.employeeId;
    record.locationId = hcmBalance.locationId;
    record.leaveType = hcmBalance.leaveType;
    record.balance = hcmBalance.balance;
    record.lastSyncedAt = Date.now();
    record.externalId = hcmBalance.externalId;

    await this.balanceRepository.save(record);
  }
}