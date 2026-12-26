import { IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Min } from 'class-validator';

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  primaryContactName?: string;

  @IsOptional()
  @IsEmail()
  primaryContactEmail?: string | null;

  @IsOptional()
  @IsString()
  salesNotes?: string;

  /** Max devices the organization may have. Send `null` to allow unlimited. */
  @IsOptional()
  @IsInt()
  @Min(1)
  deviceLimit?: number | null;

  /** Decimal byte count. Send null to remove the limit. */
  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d{0,18}$/)
  storageLimitBytes?: string | null;
}
