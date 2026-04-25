import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { RequestModule } from './modules/request/request.module';
import { BalanceModule } from './modules/balance/balance.module';
import { SyncModule } from './modules/sync/sync.module';
import { TimeOffBalance } from './database/entities/time-off-balance.entity';
import { TimeOffRequest } from './database/entities/time-off-request.entity';
import { BalanceSyncEvent } from './database/entities/balance-sync-event.entity';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'better-sqlite3',
      database: process.env.DATABASE_PATH || './data/timeoff.db',
      entities: [TimeOffBalance, TimeOffRequest, BalanceSyncEvent],
      synchronize: true,
      logging: process.env.NODE_ENV === 'development',
    }),
    ScheduleModule.forRoot(),
    RequestModule,
    BalanceModule,
    SyncModule,
  ],
  controllers: [AppController],
})
export class AppModule {}