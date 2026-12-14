import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PushModule } from '../push/push.module.js';
import { PlanAdminController, PlanController, PlanRequestController } from './plan.controller.js';
import { PlanService } from './plan.service.js';

/** เจ้าของบ้านเปลี่ยนแพ็กเกจเอง · คำขอ+สลิป · หมดอายุกลับฟรี */
@Module({
  imports: [AuthModule, PushModule],
  controllers: [PlanController, PlanRequestController, PlanAdminController],
  providers: [PlanService],
  exports: [PlanService],
})
export class PlanModule {}
