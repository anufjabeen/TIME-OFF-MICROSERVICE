import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';

@Injectable()
export class HcmService {
  private readonly logger = new Logger(HcmService.name);
  private readonly HCM_BASE_URL = process.env.HCM_API_URL || 'http://localhost:3001';
  private readonly REQUEST_TIMEOUT = 5000;
  private retryCount = 0;
  private maxRetries = 3;

  async getBalance(employeeId: string, locationId: string, leaveType: string): Promise<number> {
    try {
      const response = await axios.get(
        `${this.HCM_BASE_URL}/api/balances/${employeeId}/${locationId}/${leaveType}`,
        { timeout: this.REQUEST_TIMEOUT },
      );
      this.retryCount = 0;
      return response.data.balance;
    } catch (error) {
      return this.handleHcmError(error, 'getBalance');
    }
  }

  async getBatchBalances(customerId: string): Promise<any[]> {
    try {
      const response = await axios.get(`${this.HCM_BASE_URL}/api/balances/batch`, {
        timeout: this.REQUEST_TIMEOUT,
        params: { customerId },
      });
      this.retryCount = 0;
      return response.data;
    } catch (error) {
      return this.handleHcmError(error, 'getBatchBalances');
    }
  }

  async submitTimeOffRequest(request: {
    employeeId: string;
    locationId: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    numberOfDays: number;
    externalRequestId: string;
  }): Promise<boolean> {
    try {
      const response = await axios.post(`${this.HCM_BASE_URL}/api/requests`, request, {
        timeout: this.REQUEST_TIMEOUT,
      });
      this.retryCount = 0;
      return response.data.success;
    } catch (error) {
      const handled = this.handleHcmError(error, 'submitTimeOffRequest');
      return handled === false ? false : true;
    }
  }

  private handleHcmError(error: any, context: string): any {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === 400) {
        this.logger.warn(`HCM validation error in ${context}: ${axiosError.message}`);
        return null;
      }

      if (axiosError.code === 'ECONNREFUSED' || axiosError.code === 'ETIMEDOUT') {
        this.retryCount++;
        if (this.retryCount < this.maxRetries) {
          this.logger.warn(`HCM unavailable, attempt ${this.retryCount}/${this.maxRetries}`);
          return null; // Serve from cache
        }
      }
    }

    this.logger.error(`HCM error in ${context}: ${error.message}`);
    throw error;
  }
}