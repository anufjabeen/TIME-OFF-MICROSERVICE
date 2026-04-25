import { Controller, Get, Post, Param, Logger } from '@nestjs/common';
import { BalanceService } from './balance.service';

@Controller('api/balances')
export class BalanceController {
  private readonly logger = new Logger(BalanceController.name);

  constructor(private readonly balanceService: BalanceService) {}

  @Get(':employeeId/:locationId/:leaveType')
  async getBalance(
    @Param('employeeId') employeeId: string,
    @Param('locationId') locationId: string,
    @Param('leaveType') leaveType: string,
  ) {
    const customerId = 'default'; // In production, extract from JWT
    const result = await this.balanceService.getBalance(
      customerId,
      employeeId,
      locationId,
      leaveType,
    );
    return result;
  }
}