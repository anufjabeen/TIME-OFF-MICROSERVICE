import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getHealth() {
    return {
      service: 'Time-Off Microservice',
      status: 'running',
      version: '1.0.0',
      endpoints: {
        health: 'GET /',
        balances: 'GET /api/balances/:employeeId/:locationId/:leaveType',
        createRequest: 'POST /api/requests',
        getRequest: 'GET /api/requests/:requestId',
        approveRequest: 'PATCH /api/requests/:requestId/approve',
        rejectRequest: 'PATCH /api/requests/:requestId/reject',
        withdrawRequest: 'PATCH /api/requests/:requestId/withdraw',
        syncBalances: 'POST /api/sync/balances',
      },
      mockHcm: 'http://localhost:3001',
    };
  }
}