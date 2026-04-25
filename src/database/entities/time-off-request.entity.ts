import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

export enum RequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  SUBMITTED = 'SUBMITTED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  WITHDRAWN = 'WITHDRAWN',
}

@Entity('time_off_requests')
@Index(['customerId', 'employeeId'])
@Index(['status'])
export class TimeOffRequest {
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

  @Column('date')
  startDate: string;

  @Column('date')
  endDate: string;

  @Column('decimal', { precision: 10, scale: 2 })
  numberOfDays: number;

  @Column({ type: 'varchar', enum: RequestStatus, enumName: 'request_status' })
  status: RequestStatus;

  @Column('varchar', { nullable: true })
  approvedBy: string;

  @Column('text', { nullable: true })
  approvalNotes: string;

  @Column('varchar', { nullable: true })
  hcmRequestId: string;

  @Column('text', { nullable: true })
  hcmError: string;

  @Column('decimal', { precision: 10, scale: 2, nullable: true })
  balanceAtTime: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}