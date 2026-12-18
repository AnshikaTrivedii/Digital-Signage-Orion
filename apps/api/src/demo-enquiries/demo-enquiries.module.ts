import { Module } from '@nestjs/common';
import { DemoEnquiriesController } from './demo-enquiries.controller';
import { DemoEnquiriesService } from './demo-enquiries.service';

@Module({
  controllers: [DemoEnquiriesController],
  providers: [DemoEnquiriesService],
})
export class DemoEnquiriesModule {}
