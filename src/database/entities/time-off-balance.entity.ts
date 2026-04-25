import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('time_off_balances')
@Index(['customerId', 'employeeId', 'locationId', 'leaveType'], { unique: true })
export class TimeOffBalance {
  @PrimaryColumn('uuid')
  id: string;

  @Column('varchar')
  customerId: string;

  @Column('varchar')
  employeeId: string;

  @Column('varchar')
  locationId: string;

  @Column('varchar')
  leaveType: string;

  @Column('decimal', { precision: 10, scale: 2 })
  balance: number;

  @Column('bigint', { nullable: true })
  lastSyncedAt: number; // timestamp in ms

  @Column('varchar', { nullable: true })
  externalId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}