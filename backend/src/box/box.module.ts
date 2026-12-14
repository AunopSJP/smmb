import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PushModule } from '../push/push.module.js';
import { SosModule } from '../sos/sos.module.js';
import { AdminBoxController } from './admin-box.controller.js';
import { AdminQrController } from './admin-qr.controller.js';
import { AdminBoxService } from './admin-box.service.js';
import { BoxAuthGuard } from './box-auth.guard.js';
import { BoxConfigService } from './box-config.service.js';
import { BoxJobService } from './box-job.service.js';
import { BoxProtocolController } from './box-protocol.controller.js';
import { BoxPreviewService } from './box-preview.service.js';
import { BoxProtocolService } from './box-protocol.service.js';
import { FirmwareService } from './firmware.service.js';
import { JobHub } from './job-hub.js';
import { OwnerBoxController } from './owner-box.controller.js';
import { OwnerBoxService } from './owner-box.service.js';
import { TechnicianRequestService } from './technician-request.service.js';
import { QrIssueService } from './qr-issue.service.js';
import { TechnicianBoxController } from './technician-box.controller.js';
import { TechnicianBoxService } from './technician-box.service.js';
import { CodeAttempts } from '../rate-limit/code-attempts.js';
import { AdminInstallRequestController, OwnerInstallRequestController } from './install-request.controller.js';
import { InstallRequestService } from './install-request.service.js';

/** ตู้: API ของตู้ `/v1/box/*` + แอดมินลงทะเบียน/ดูตู้/งานทดสอบ/ค่าตั้งค่า + เจ้าของบ้านผูกตู้ (เฟส 2) */
@Module({
  imports: [AuthModule, PushModule, SosModule],
  controllers: [BoxProtocolController, AdminBoxController, AdminQrController, OwnerBoxController, TechnicianBoxController, OwnerInstallRequestController, AdminInstallRequestController],
  providers: [AdminBoxService, BoxAuthGuard, BoxConfigService, BoxJobService, BoxPreviewService, BoxProtocolService, CodeAttempts, FirmwareService, JobHub, OwnerBoxService, QrIssueService, TechnicianBoxService, TechnicianRequestService, InstallRequestService],
  exports: [BoxAuthGuard, BoxConfigService, BoxJobService, QrIssueService],
})
export class BoxModule {}
