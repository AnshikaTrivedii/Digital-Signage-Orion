import { Body, Controller, Headers, Ip, Post } from '@nestjs/common';
import { CreateDemoEnquiryDto } from './dto/create-demo-enquiry.dto';
import { DemoEnquiriesService } from './demo-enquiries.service';

@Controller('demo-enquiries')
export class DemoEnquiriesController {
  constructor(private readonly demoEnquiriesService: DemoEnquiriesService) {}

  @Post()
  create(
    @Body() dto: CreateDemoEnquiryDto,
    @Ip() sourceIp: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.demoEnquiriesService.create(dto, {
      sourceIp: sourceIp || undefined,
      userAgent: userAgent?.slice(0, 500),
    });
  }
}
