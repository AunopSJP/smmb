import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BoxModule } from '../box/box.module.js';
import { PushModule } from '../push/push.module.js';
import { AgencyController, AgencyMapController } from './agency.controller.js';
import { AgencyService } from './agency.service.js';
import { AgencyTodayService } from './agency-today.service.js';
import { ZoneRequestService } from './zone-request.service.js';
import { AgencyRequestController, HouseController, OwnerBoxAgencyController, OwnerZoneRequestController, ZoneController } from './zone.controller.js';
import { ZoneService } from './zone.service.js';

@Module({
  imports: [AuthModule, PushModule, BoxModule],
  controllers: [AgencyMapController, AgencyController, ZoneController, HouseController, OwnerZoneRequestController, OwnerBoxAgencyController, AgencyRequestController],
  providers: [AgencyService, ZoneService, AgencyTodayService, ZoneRequestService],
})
export class AgencyModule {}
