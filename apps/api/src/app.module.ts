import { PlatformModule } from './platform/platform.module';
import { BillingModule } from './billing/billing.module';
import { Module } from '@nestjs/common';
import { AppService } from './app.service';
import { AssetsModule } from './assets/assets.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { ClientDataModule } from './client-data/client-data.module';
import { DemoEnquiriesModule } from './demo-enquiries/demo-enquiries.module';
import { HealthController } from './health.controller';
import { ObservabilityModule } from './observability/observability.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PlayerModule } from './player/player.module';
import { PlayerReleaseModule } from './player-release/player-release.module';
import { PrismaModule } from './prisma/prisma.module';
import { S3Module } from './s3/s3.module';
import { SchedulingModule } from './scheduling/scheduling.module';
import { SyncModule } from './sync/sync.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    PrismaModule,
    PlatformModule,
    BillingModule,
    ObservabilityModule,
    S3Module,
    SyncModule,
    AuditModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    AssetsModule,
    ClientDataModule,
    DemoEnquiriesModule,
    SchedulingModule,
    PlayerModule,
    PlayerReleaseModule,
  ],
  controllers: [HealthController],
  providers: [AppService],
})
export class AppModule {}

