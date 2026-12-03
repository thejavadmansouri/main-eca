import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Matches } from 'class-validator';

export class CreateTreasuryAccountDto {
  @IsString() @Matches(/\S/, { message: "نام حساب را وارد کنید." })
  name: string;
  @IsIn(['BANK', 'CASH_DESK', 'PETTY_CASH'])
  type: string; // BANK, CASH_DESK, PETTY_CASH
  @IsOptional() @IsString()
  accountNumber?: string;
  @IsOptional() @IsString()
  iban?: string;
  @IsOptional() @IsString()
  bankName?: string;
  @IsOptional() @IsString()
  branchName?: string;
  @IsOptional() @IsNumber()
  balance?: number;
  @IsOptional() @IsString()
  posTerminalId?: string;
  @IsOptional() @IsString()
  notes?: string;
}

export class UpdateTreasuryAccountDto {
  @IsOptional() @IsString() @Matches(/\S/, { message: "نام حساب را وارد کنید." })
  name?: string;
  @IsOptional() @IsString()
  accountNumber?: string;
  @IsOptional() @IsString()
  iban?: string;
  @IsOptional() @IsString()
  bankName?: string;
  @IsOptional() @IsString()
  branchName?: string;
  @IsOptional() @IsNumber()
  balance?: number;
  @IsOptional() @IsString()
  posTerminalId?: string;
  @IsOptional() @IsBoolean()
  isActive?: boolean;
  @IsOptional() @IsString()
  notes?: string;
}

export class RegisterChequeDto {
  number: string;
  sayadId?: string;
  chequeType?: string; // RECEIVABLE, PAYABLE
  amount: number;
  bankName: string;
  branch?: string;
  holderName?: string;
  drawerNationalId?: string;
  dueDate: string;
  note?: string;
}

export class DepositChequeDto {
  targetAccountId: string;
  depositDate?: string;
}

export class ClearChequeDto {
  targetAccountId?: string;
  clearDate?: string;
}

export class BounceChequeDto {
  bounceReason: string;
  bouncedDate?: string;
}

export class EndorseChequeDto {
  endorsedTo: string;
  endorsedDate?: string;
  note?: string;
}

export class TransferFundsDto {
  sourceAccountId: string;
  targetAccountId: string;
  amount: number;
  trackingCode?: string;
  description: string;
}
