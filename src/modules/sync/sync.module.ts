import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TimeOffBalance } from '../../database/entities/time-off-balance.entity';
import { BalanceSyncEvent } from '../../database/entities/balance-sync-event.entity';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { HcmModule } from '../hcm/hcm.module';

@Module({
  imports: [TypeOrmModule.forFeature([TimeOffBalance, BalanceSyncEvent]), HcmModule],
  providers: [SyncService],
  controllers: [SyncController],
  exports: [SyncService],
})
export class SyncModule {}