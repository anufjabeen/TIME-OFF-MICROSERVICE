import { IsString, IsDateString, IsNumber, Min } from 'class-validator';

export class CreateRequestDto {
  @IsString()
  locationId: string;

  @IsString()
  leaveType: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsNumber()
  @Min(0.5)
  numberOfDays: number;
}