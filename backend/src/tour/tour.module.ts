import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PushModule } from '../push/push.module.js';
import { CodeAttempts } from '../rate-limit/code-attempts.js';
import { TourAdminController, TourController } from './tour.controller.js';
import { TourGuardService } from './tour-guard.service.js';
import { TourRoundService } from './tour-round.service.js';
import { TourScanService } from './tour-scan.service.js';
import { TourTermsGuard } from './tour-terms.guard.js';
import { TourService } from './tour.service.js';

/**
 * แพ็กเกจจุดตรวจ (guard tour) — แยกจากระบบตู้ ใช้คำนำหน้า tour ทุกอย่าง
 * ห้าม import BoxModule / แตะตาราง box_*
 */
@Module({
  imports: [AuthModule, PushModule],
  controllers: [TourController, TourAdminController],
  providers: [TourService, TourGuardService, TourScanService, TourRoundService, TourTermsGuard, CodeAttempts],
  exports: [TourRoundService],
})
export class TourModule {}
