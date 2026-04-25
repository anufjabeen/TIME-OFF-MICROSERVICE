import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm';

export enum SyncType {
  BATCH = 'BATCH',
  INCREMENTAL = 'INCREMENTAL',
  ON_DEMAND = 'ON_DEMAND',
}

export enum SyncStatus {
  STARTED = 'STARTED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

@Entity('balance_sync_events')
export class BalanceSyncEvent {
  @PrimaryColumn('uuid')
  id: string;

  @Column('varchar')
  customerId: string;

  @Column({ type: 'varchar', enum: SyncType, enumName: 'sync_type' })
  syncType: SyncType;

  @Column({ type: 'varchar', enum: SyncStatus, enumName: 'sync_status' })
  status: SyncStatus;

  @Column('int', { default: 0 })
  recordsProcessed: number;

  @Column('int', { default: 0 })
  recordsSucceeded: number;

  @Column('int', { default: 0 })
  recordsFailed: number;

  @Column('text', { nullable: true })
  errorMessage: string;

  @Column('bigint')
  startedAt: number;

  @Column('bigint', { nullable: true })
  completedAt: number;

  @CreateDateColumn()
  createdAt: Date;
}