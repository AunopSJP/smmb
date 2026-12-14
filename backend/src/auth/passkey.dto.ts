import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { normalizePhone } from './phone.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PasskeySetupOptionsDto {
  @Transform(({ value }) => normalizePhone(value) ?? value)
  @IsString()
  @Matches(/^0[1-9]\d{8}$/)
  phone!: string;

  @IsString()
  @Length(8, 128)
  password!: string;

  @Transform(trim)
  @IsString()
  @Length(10, 40)
  code!: string;
}

export class PasskeyAssertionDto {
  @Transform(trim)
  @IsString()
  @Length(20, 200)
  ticket!: string;

  /** AuthenticationResponseJSON / RegistrationResponseJSON จากเบราว์เซอร์ */
  @IsObject()
  response!: Record<string, unknown>;
}

export class PasskeySetupFinishDto extends PasskeyAssertionDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  device_name?: string;
}
