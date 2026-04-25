import { Controller, Post, Get, Param, Logger } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncType } from '../../database/entities/balance-sync-event.entity';

@Controller('api/sync')
export class SyncController {
  private readonly logger = new Logger(SyncController.name);

  constructor(private readonly syncService: SyncService) {}

  @Post('balances')
  async triggerSync() {
    const customerId = 'default'; // Extract from JWT in production
    return this.syncService.syncBalances(customerId, SyncType.ON_DEMAND);
  }
}