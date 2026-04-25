import { Controller, Post, Get, Patch, Body, Param, Logger } from '@nestjs/common';
import { RequestService } from './request.service';
import { CreateRequestDto } from './dto/create-request.dto';
import { ApproveRequestDto } from './dto/approve-request.dto';

@Controller('api/requests')
export class RequestController {
  private readonly logger = new Logger(RequestController.name);

  constructor(private readonly requestService: RequestService) {}

  @Post()
  async createRequest(@Body() dto: CreateRequestDto) {
    const customerId = 'default'; // Extract from JWT in production
    const employeeId = 'emp-123'; // Extract from JWT in production
    return this.requestService.createRequest(customerId, employeeId, dto);
  }

  @Get(':requestId')
  async getRequest(@Param('requestId') requestId: string) {
    return this.requestService.getRequest(requestId);
  }

  @Patch(':requestId/approve')
  async approveRequest(
    @Param('requestId') requestId: string,
    @Body() dto: ApproveRequestDto,
  ) {
    const customerId = 'default';
    const approverId = 'mgr-456'; // Extract from JWT in production
    return this.requestService.approveRequest(customerId, requestId, approverId, dto.notes);
  }

  @Patch(':requestId/reject')
  async rejectRequest(@Param('requestId') requestId: string, @Body() dto: ApproveRequestDto) {
    const approverId = 'mgr-456';
    return this.requestService.rejectRequest(requestId, approverId, dto.notes);
  }

  @Patch(':requestId/withdraw')
  async withdrawRequest(@Param('requestId') requestId: string) {
    return this.requestService.withdrawRequest(requestId);
  }
}