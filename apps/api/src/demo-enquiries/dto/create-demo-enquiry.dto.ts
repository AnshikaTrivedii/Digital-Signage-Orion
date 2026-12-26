import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDemoEnquiryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  companyName!: string;

  @IsEmail()
  @MaxLength(200)
  businessEmail!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(40)
  phoneNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  numberOfScreens!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  message!: string;
}
