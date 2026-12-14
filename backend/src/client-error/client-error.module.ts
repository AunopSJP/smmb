import { Global, Module } from '@nestjs/common';
import { ClientErrorController } from './client-error.controller.js';
import { ClientErrorService } from './client-error.service.js';

// Global เหมือน AuditModule — exception filter (APP_FILTER ใน AppModule) เรียก service ได้
@Global()
@Module({
  controllers: [ClientErrorController],
  providers: [ClientErrorService],
  exports: [ClientErrorService],
})
export class ClientErrorModule {}
